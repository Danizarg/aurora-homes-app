import { Fragment, type ReactNode } from "react";

/**
 * A translated sentence with something tappable or styled inside it: `text` still has its {names},
 * and each is replaced by the matching part, wherever the language puts it.
 */
export function Sentence({ text, parts }: { text: string; parts: Record<string, ReactNode> }) {
  return text.split(/(\{\w+\})/).map((piece, i) => <Fragment key={i}>{/^\{\w+\}$/.test(piece) ? (parts[piece.slice(1, -1)] ?? piece) : piece}</Fragment>);
}
