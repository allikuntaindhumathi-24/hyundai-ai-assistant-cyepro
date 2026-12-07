function renderInlineFormatting(text) {
  const normalized = String(text || "").replace(/<br\s*\/?>/gi, " ");
  const parts = normalized.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#111827]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[11px] text-[#1D4ED8]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-[#374151]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

function isTableSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = trimmed
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function parseAnswerBlocks(content) {
  const lines = String(content || "").split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]+)?\s*$/);
    if (fenceMatch) {
      const language = fenceMatch[1] || "text";
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) {
        i += 1;
      }
      blocks.push({
        type: "code",
        language,
        code: codeLines.join("\n"),
      });
      continue;
    }

    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        const rowCells = splitTableRow(lines[i]);
        if (rowCells.length > 0) rows.push(rowCells);
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: "heading", text: headingMatch[2] });
      i += 1;
      continue;
    }

    if (/^(?:[-*•]|\d+\.)\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items = [];
      while (i < lines.length && /^(?:[-*•]|\d+\.)\s+/.test(lines[i].trim())) {
        const rawLine = lines[i];
        const leadingSpaces = rawLine.match(/^\s*/)?.[0]?.length || 0;
        items.push({
          text: rawLine.trim().replace(/^(?:[-*•]|\d+\.)\s+/, ""),
          nested: leadingSpaces >= 2,
        });
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const paraLines = [];
    while (i < lines.length) {
      const curr = lines[i].trim();
      if (
        !curr ||
        curr.startsWith("```") ||
        /^#{1,3}\s+/.test(curr) ||
        /^(?:[-*•]|\d+\.)\s+/.test(curr) ||
        (curr.includes("|") &&
          i + 1 < lines.length &&
          isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(lines[i].trimEnd());
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", text: paraLines.join("\n") });
    }
  }

  return blocks;
}

export default function MarkdownMessage({ content }) {
  const blocks = parseAnswerBlocks(content);

  if (blocks.length === 0) {
    return <p className="text-sm leading-relaxed text-[#374151]">{content}</p>;
  }

  return (
    <div className="space-y-3 text-sm leading-relaxed text-[#374151]">
      {blocks.map((block, blockIdx) => {
        if (block.type === "code") {
          return (
            <div
              key={blockIdx}
              className="overflow-hidden rounded-xl border border-[#262B38] bg-[#181B23] text-[#E5E7EB]"
            >
              <div className="flex items-center justify-between border-b border-[#262B38] px-3 py-1.5 font-mono text-[10px] tracking-wider text-[#9CA3AF] uppercase">
                <span>{block.language}</span>
              </div>
              <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-[#F9FAFB]">
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === "heading") {
          return (
            <h4
              key={blockIdx}
              className="font-display text-sm font-bold text-[#111827]"
            >
              {renderInlineFormatting(block.text)}
            </h4>
          );
        }

        if (block.type === "table") {
          return (
            <div
              key={blockIdx}
              className="my-2 overflow-x-auto rounded-xl border border-[#E5E7EB] border-l-4 border-l-[#2563EB] bg-white shadow-2xs"
            >
              <table className="min-w-full border-collapse text-left text-xs sm:text-[13px]">
                <thead className="bg-[#181B23] text-white">
                  <tr>
                    {block.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        className="px-3.5 py-2.5 font-semibold whitespace-nowrap"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={rIdx % 2 === 1 ? "bg-[#F9FAFB]" : "bg-white"}
                    >
                      {block.headers.map((_, cIdx) => {
                        const cellText = row[cIdx] || "—";
                        const isUnavailable =
                          /not specified|unavailable|not mentioned|not available/i.test(
                            cellText
                          );
                        return (
                          <td
                            key={cIdx}
                            className={`px-3.5 py-2.5 align-top ${
                              cIdx === 0
                                ? "font-semibold text-[#111827] whitespace-nowrap"
                                : isUnavailable
                                  ? "italic text-[#9CA3AF]"
                                  : "text-[#374151]"
                            }`}
                          >
                            {renderInlineFormatting(cellText)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "list") {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag
              key={blockIdx}
              className={`${
                block.ordered ? "list-decimal" : "list-disc"
              } space-y-1 pl-5`}
            >
              {block.items.map((item, itemIdx) => (
                <li
                  key={itemIdx}
                  className={item.nested ? "ml-4 list-[circle]" : undefined}
                >
                  {renderInlineFormatting(item.text)}
                </li>
              ))}
            </ListTag>
          );
        }

        return (
          <p key={blockIdx} className="whitespace-pre-line">
            {renderInlineFormatting(block.text)}
          </p>
        );
      })}
    </div>
  );
}
