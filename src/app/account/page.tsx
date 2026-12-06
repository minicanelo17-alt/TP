import type { Metadata } from "next";
import AccountClient from "./account-client";
import "./account.css";

export const metadata: Metadata = {
  title: "Вход и регистрация — TransPort",
  description: "Создайте аккаунт заказчика или перевозчика на платформе TransPort.",
};

export default function AccountPage() {
  return <AccountClient />;
}
