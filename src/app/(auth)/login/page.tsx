import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your lyra.host anime creative studio.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;

  return (
    <main
      id="main-content"
      className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16"
    >
      <LoginForm nextPath={params.next} />
    </main>
  );
}
