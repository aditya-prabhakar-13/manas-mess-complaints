import { redirect } from "next/navigation";
import Link from "next/link";
import { getAdminSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { AdminLoginForm } from "./AdminLoginForm";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const session = await getAdminSession();
  if (session) {
    redirect("/admin");
  }

  return (
    <>
      <TopBar area="Admin" home="/admin" />
      <main id="main" className="page">
        <div className="wrap wrap-s">
          <div className="page-head">
            <div>
              <h1>Administrator access</h1>
              <p>Administration portal</p>
            </div>
          </div>

          <div className="card">
            <AdminLoginForm />

            <hr className="rule" />

            <div className="row between small">
              <Link href="/" className="muted">
                Boarder home
              </Link>
              <Link href="/smc" className="muted">
                SMC portal
              </Link>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
