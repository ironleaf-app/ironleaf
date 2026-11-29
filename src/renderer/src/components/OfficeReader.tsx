import { useEffect, useMemo, useState } from 'react';
import markdownIt from 'markdown-it';
import type { OfficePreview } from '../../../shared/office-preview';
import { errorMessage } from '../lib/errors';

export function OfficeReader({ file, project, modified }: { file: string; project?: string; modified?: number }) {
  const [doc, setDoc] = useState<OfficePreview | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let live = true;
    setDoc(null);
    setError('');
    setIndex(0);
    window.nv.files.officePreview(file, project).then(d => live && setDoc(d), e => live && setError(errorMessage(e)));
    return () => { live = false; };
  }, [file, project, modified]);
  const html = useMemo(() => {
    if (doc?.kind !== 'word') return '';
    const md = markdownIt({ html: false });
    // Document text cannot supply a resource URL. Only embedded raster images are displayed.
    md.renderer.rules.image = (tokens, i) => {
      const src = doc.images[tokens[i].attrGet('src') ?? ''];
      const alt = md.utils.escapeHtml(tokens[i].content);
      return typeof src === 'string' && src.startsWith('data:image/') ? `<img src="${src}" alt="${alt}">` : alt;
    };
    md.renderer.rules.link_open = () => '<span>';
    md.renderer.rules.link_close = () => '</span>';
    return md.render(doc.markdown);
  }, [doc]);
  if (error) return <p className="hint" role="status">{error}</p>;
  if (!doc) return <div className="pf-loading" aria-label="Reading document" />;
  const section = doc.kind === 'word' ? null : doc.sections[index];
  return <div className="office-reader">
    {doc.kind !== 'word' && doc.sections.length > 0 && <label className="office-picker">{doc.kind === 'slides' ? 'Slide' : 'Sheet'}
      <select value={index} onChange={e => setIndex(Number(e.target.value))}>{doc.sections.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select>
    </label>}
    {doc.kind === 'word' ? <article className="office-paper markdown" dangerouslySetInnerHTML={{ __html: html }} /> :
      section && 'rows' in section ? <div className="office-grid"><table aria-label={section.name}><tbody>{section.rows.map((r, i) => <tr key={i}>{r.map((cell,j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div> :
      section && 'text' in section ? <article className="office-paper"><h2>{section.name}</h2>{section.text.split('\n').filter(Boolean).map((line,i) => <p key={i}>{line}</p>)}</article> : <p>No readable content.</p>}
  </div>;
}
