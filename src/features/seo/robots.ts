// `/robots.txt` текстом, а не через `MetadataRoute.Robots`: в нём нет `Clean-param` (ADR-082).
// Служебные `/api/*` поисковикам не нужны; ушедший репетитор и 404 скрыты тегом `noindex`,
// а не здесь: закрытую в robots.txt страницу поисковик не прочитает и тег не увидит.
// staging закрывает Caddy (`X-Robots-Tag: noindex` и basic auth, docs/architecture.md, раздел 9).

/**
 * Параметры адреса, которые не меняют страницу: контекст формы (`tutorLeadUrl`, `leadAnchor`)
 * и UTM-метки рекламы. `Clean-param` – директива Яндекса: по ссылкам с ними он не обходит
 * копии страницы. Google её не знает и пропускает, ему хватает `canonical`.
 */
export const CLEAN_PARAMS = [
  ['entry', 'subject', 'goal', 'grade'],
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'],
] as const;

export function robotsTxt(siteUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    ...CLEAN_PARAMS.map((params) => `Clean-param: ${params.join('&')}`),
    '',
    `Sitemap: ${new URL('/sitemap.xml', siteUrl).href}`,
    '',
  ].join('\n');
}
