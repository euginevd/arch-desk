/** Whether something outside is connected. The words are always there, so it's never colour alone. */
export const Connection = ({ on }: { on: boolean }) => (
  <span className={on ? "connection on" : "connection"}>{on ? "Connected" : "Not connected"}</span>
);
