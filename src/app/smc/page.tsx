import { redirect } from "next/navigation";
import Link from "next/link";
import { getSmcSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { SmcLoginForm } from "./SmcLoginForm";

export const dynamic = "force-dynamic";

export default async function SmcLoginPage() {
  const session = await getSmcSession();
  if (session) {
    redirect("/smc/complaints");
  }

  return (
    <>
      <TopBar area="SMC" home="/smc" />
      <main id="main" className="page">
        <div className="wrap wrap-s">
          <div className="page-head">
            <div>
              <h1>SMC member access</h1>
              <p>SMC committee portal</p>
            </div>
          </div>

          <div className="stack">
            <div className="card">
              <SmcLoginForm />
              <hr className="rule" />
              <p className="small">
                <Link href="/smc/forgot">Forgot password?</Link>
              </p>
            </div>

            <p className="small muted">
              <Link href="/login">Boarder complaint form access</Link>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
