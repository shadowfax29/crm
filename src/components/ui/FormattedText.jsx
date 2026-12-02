import React from 'react'

const URL_RE = /(https?:\/\/[^\s<>"')\]]+)/g

/**
 * Shows user-written text (notes, comments, descriptions, MOM) exactly as it
 * was typed: line breaks, blank lines between paragraphs, "-"/"•"/"1."
 * bullets and indentation are all kept. Long words/URLs wrap instead of
 * overflowing, and links are clickable.
 *
 * Plain text only — never rendered as HTML, so nothing typed can inject markup.
 */
export default function FormattedText({ text, className = '', as: Tag = 'div' }) {
  if (text === null || text === undefined || text === '') return null
  const parts = String(text).replace(/\r\n?/g, '\n').split(URL_RE)
  return (
    <Tag className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed ${className}`}>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-brand-600 underline decoration-brand-300 underline-offset-2 hover:text-brand-700 dark:text-brand-400"
          >
            {part}
          </a>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </Tag>
  )
}
