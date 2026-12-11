import Link from "next/link";
import { TopBar } from "@/components/TopBar";

export default function SmcForgotPasswordPage() {
  return (
    <>
      <TopBar area="SMC" home="/smc" />
      <main id="main" className="page">
        <div className="wrap wrap-s">
          <div className="page-head">
            <div>
              <h1>Password recovery</h1>
              <p>SMC committee portal</p>
            </div>
          </div>

          <div className="card stack">
            <h2>Reset request instructions</h2>
            <div className="panel">
              <p className="strong">
                Contact developer: Aditya Prabhakar, Welfare Secretary, Manas Hostel
              </p>
            </div>
            <p className="small muted">
              SMC credentials are administrative accounts issued by hostel authorities. Password resets require verification by the Welfare Secretary or Hostel Administrator.
            </p>
            <Link href="/smc" className="btn btn-block">
              Back to SMC login
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
