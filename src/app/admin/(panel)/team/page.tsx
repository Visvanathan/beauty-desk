import { redirect } from "next/navigation";

export default function TeamIndex() {
  redirect("/admin/team/users");
}
