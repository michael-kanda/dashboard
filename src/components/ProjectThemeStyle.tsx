// src/components/ProjectThemeStyle.tsx
// Eigene Farben eines Projekts aus Admin → Design. Steht im Body nach dem allgemeinen Design im Head
// und gewinnt dadurch bei gleichen Selektoren. Ohne eigene Farben wird nichts ausgegeben.
import { projectThemeToCss } from '@/lib/theme';
import { getCachedTheme, readProjectTheme } from '@/lib/theme-store';

export default async function ProjectThemeStyle({ projectId }: { projectId: string }) {
  const [base, project] = await Promise.all([getCachedTheme(), readProjectTheme(projectId)]);
  const css = projectThemeToCss(base, project);
  if (!css) return null;
  return <style id="project-theme" dangerouslySetInnerHTML={{ __html: css }} />;
}
