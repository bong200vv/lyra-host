import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata: Metadata = {
  title: "Create account",
  description:
    "Create a free lyra.host studio workspace and claim your creator handle.",
};

export default async function SignupPage({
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
      <SignupForm nextPath={params.next} />
    </main>
  );
}
