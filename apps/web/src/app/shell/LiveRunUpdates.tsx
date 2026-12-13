import { useWorkspace } from '../context';
import { useRunStream } from '../data';

/** Keeps the project's live run stream open while the dashboard is shown. Renders nothing. */
export function LiveRunUpdates() {
  const { projectId } = useWorkspace();
  useRunStream(projectId);
  return null;
}
