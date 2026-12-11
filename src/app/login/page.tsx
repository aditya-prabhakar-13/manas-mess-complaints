import { redirect } from "next/navigation";
import { getBoarderSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  // If already authenticated, redirect to complaint form
  const session = await getBoarderSession();
  if (session) {
    redirect("/");
  }

  return (
    <>
      <TopBar area="Boarder portal" />
      <main id="main" className="page">
        <div className="wrap wrap-s">
          <div className="page-head">
            <div>
              <h1>Log in</h1>
              <p>Access restricted to registered boarders.</p>
            </div>
          </div>
          <div className="card">
            <LoginForm />
          </div>
        </div>
      </main>
    </>
  );
}
