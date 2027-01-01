import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import Desk from "./desk";
import "./desk.css";
export const metadata = {
  title: "Кабинет заказчика · TransPort",
  robots: { index: false, follow: false },
};
export default async function Customer() {
  const user = await getCurrentUser();
  if (!user) redirect("/account?mode=login&next=%2Faccount%2Fcustomer");
  if (user.role !== "customer") redirect("/account/carrier");
  return <Desk user={user} />;
}
