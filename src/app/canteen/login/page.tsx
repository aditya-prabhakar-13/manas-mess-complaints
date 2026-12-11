import { redirect } from "next/navigation";
import Link from "next/link";
import { getCanteenSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { CanteenLoginForm } from "./CanteenLoginForm";

export const dynamic = "force-dynamic";

export default async function CanteenLoginPage() {
  const session = await getCanteenSession();
  if (session) {
    redirect("/canteen/desk");
  }

  return (
    <>
      <TopBar area="Canteen desk" />
      <main id="main" className="page">
        <div className="wrap wrap-s">
          <div className="page-head">
            <div>
              <h1>Canteen staff login</h1>
              <p>Canteen staff access.</p>
            </div>
          </div>

          <div className="stack">
            <div className="card">
              <CanteenLoginForm />
            </div>

            <p className="small">
              <Link href="/" className="muted">
                Boarder home
              </Link>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
