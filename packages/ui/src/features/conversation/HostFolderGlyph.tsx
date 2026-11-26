/**
 * The two-tone folder of the host folder picker, as Finder and Material draw a folder: a darker back
 * with its tab and a lighter front. Exception to the lucide-only rule: lucide has only an outline
 * folder, and the owner asked for the filled Finder look. Its colours are the `--host-folder-*`
 * properties of `styles/agent-folders.css`, made from the `--openbot-file-blue` token.
 */
export function HostFolderGlyph() {
  return (
    <svg class="host-folder-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path
        class="host-folder-glyph-back"
        d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"
      />
      <path class="host-folder-glyph-front" d="M2 9h20v9c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V9z" />
    </svg>
  );
}
