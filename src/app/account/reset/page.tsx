import type { Metadata } from "next";
import ResetPassword from "./reset-password";
import "../account.css";
import "./reset.css";

export const metadata: Metadata = {
  title: "Восстановление пароля — TransPort",
  description: "Получите одноразовый код на email регистрации и установите новый пароль TransPort.",
};

export default function ResetPasswordPage() {
  return <ResetPassword />;
}
