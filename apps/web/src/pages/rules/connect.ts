import { problem, type Connection, type RulesApi } from "../../api";

/**
 * Connects a repo, then reads its rules straight away. The connection stands when the reading
 * fails, so that says why instead of failing both.
 */
export async function connectAndLoad(
  api: RulesApi,
  repo: string,
  branch: string,
): Promise<{ connection: Connection; loaded: number | null; problem: string | null }> {
  const connection = await api.connect(repo, branch);
  try {
    const { version } = await api.sync();
    return { connection, loaded: version.number, problem: null };
  } catch (caught) {
    return { connection, loaded: null, problem: problem(caught) };
  }
}
