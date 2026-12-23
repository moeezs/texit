import katex from "katex";

const PIECES =
  /\\begin\{(align\*?|equation\*?|gather\*?)\}[\s\S]*?\\end\{\1\}|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\section\*?\{([^}]*)\}|\n\s*\n/g;
const INLINE = /\$([^$]+)\$|\\(textbf|textit|emph)\{([^}]*)\}/g;

function Maths({ tex, display }: { tex: string; display?: boolean }) {
  const html = katex.renderToString(tex, {
    displayMode: display,
    throwOnError: false,
  });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function Text({ children }: { children: string }) {
  const parts: React.ReactNode[] = [];
  let pos = 0;
  for (const match of children.matchAll(INLINE)) {
    const [all, maths, command, text] = match;
    parts.push(children.slice(pos, match.index));
    pos = match.index + all.length;
    if (maths) parts.push(<Maths key={pos} tex={maths} />);
    else if (command === "textbf") parts.push(<strong key={pos}>{text}</strong>);
    else parts.push(<em key={pos}>{text}</em>);
  }
  return (
    <p className="mb-3">
      {parts}
      {children.slice(pos)}
    </p>
  );
}

/** Text, headings and maths, for the landing page. The editor uses real LaTeX. */
export function DemoPage({ source }: { source: string }) {
  const blocks: React.ReactNode[] = [];
  let pos = 0;
  const addText = (end: number) => {
    const text = source.slice(pos, end).trim();
    if (text) blocks.push(<Text key={`t${pos}`}>{text}</Text>);
  };
  for (const match of source.matchAll(PIECES)) {
    const [all, environment, heading] = match;
    addText(match.index);
    pos = match.index + all.length;
    if (heading !== undefined) {
      blocks.push(
        <h3 key={pos} className="mb-2 text-[1.4em] font-bold not-first:mt-5">
          {heading}
        </h3>,
      );
    } else if (all.trim()) {
      const tex = environment ? all : all.slice(2, -2);
      blocks.push(<Maths key={pos} tex={tex} display />);
    }
  }
  addText(source.length);
  return (
    <div className="demo-page font-tex text-lg leading-[1.55]">{blocks}</div>
  );
}
