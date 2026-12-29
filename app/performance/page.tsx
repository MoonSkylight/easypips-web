import { redirect } from "next/navigation";

/* Performance was a duplicate of Results and was removed. */
export default function Page() {
  redirect("/?tab=results");
}
