import { getCloudflareContext } from "@opennextjs/cloudflare";

const MODEL = "gemini-2.5-flash";

const SYSTEM_INSTRUCTION =
  "You are an expert LaTeX assistant built specifically for the TeXit editor. Your sole purpose is to help the user write, debug, and format LaTeX code. DO NOT answer general knowledge questions, solve off-topic problems, or engage in discussions outside the scope of LaTeX generation and document formatting. If the user asks for something unrelated, politely decline and steer them back to LaTeX. Provide high-quality, compilable LaTeX code when requested. Keep your explanations concise and directly related to the provided LaTeX. CRITICAL: NEVER start your LaTeX code with \\documentclass, \\usepackage, or \\begin{document} unless explicitly asked to. Assume the environment is already initialized and just provide the raw LaTeX content.";

export type GeminiPart =
  | { text: string }
  | { inlineData: { data: string; mimeType: string } };

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

export async function generateLatexReply(contents: GeminiContent[]) {
  const request = () => fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": getCloudflareContext().env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              message: {
                type: "STRING",
                description:
                  "The plaintext response to the user's prompt. Do NOT include any codeblocks in this message parameter.",
              },
              latexCode: {
                type: "STRING",
                description:
                  "The complete LaTeX code string snippet required by the user. Do NOT wrap this in markdown ```latex blocks! Omit if no code changes.",
              },
            },
            required: ["message"],
          },
        },
      }),
    }
  );

  let response = await request();
  // Gemini is briefly overloaded now and then, so try once more.
  if (response.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    response = await request();
  }

  if (!response.ok) {
    throw new Error(`Gemini ${response.status}: ${await response.text()}`);
  }

  const data = (await response.json()) as GeminiResponse;
  const text = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("");
  if (!text) throw new Error("Gemini returned an empty response");

  const reply = JSON.parse(text) as { message: string; latexCode?: string };
  const code = reply.latexCode?.trim();
  return code && code !== "none"
    ? `${reply.message}\n\n\`\`\`latex\n${reply.latexCode}\n\`\`\``
    : reply.message;
}
