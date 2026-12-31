import { redirect } from "next/navigation";
import { FREE_MODE } from "../../lib/freeMode";
export default function Page() { if (FREE_MODE) redirect("/?tab=signals"); redirect("/?tab=signals"); }
