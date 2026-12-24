// The workspace's own day depends on its zone and day-start hour, and only the server works that
// out: the client is deliberately decoupled from the domain package and nothing in the API
// reports it. So planning offers this as the date to start from and shows it, rather than
// writing a day the user never saw. See the issue about exposing the workspace day.
export function browserDay(now: number = Date.now()): string {
  const date = new Date(now);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
