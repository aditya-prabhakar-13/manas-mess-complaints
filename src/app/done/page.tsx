import { redirect } from "next/navigation";
import Link from "next/link";
import { getBoarderSession } from "@/lib/auth";
import { logoutBoarderAction } from "@/actions/boarder-auth";
import { formatISTDateTime } from "@/lib/date-utils";
import { TopBar } from "@/components/TopBar";

export const dynamic = "force-dynamic";

export default async function DonePage() {
  const session = await getBoarderSession();
  if (!session) {
    redirect("/login");
  }

  const submissionTime = formatISTDateTime(new Date());

  return (
    <>
      <TopBar area="Mess complaint portal" logout={logoutBoarderAction} />
      <main id="main" className="page">
        <div className="wrap wrap-s stack-l">
          <section className="card fill-lime stack" aria-labelledby="done-title">
            <h1 id="done-title">Complaint recorded</h1>
            <p>
              Your complaint has been logged and submitted to the Services Managing Committee
              (SMC) for review.
            </p>
          </section>

          <dl className="kv panel">
            <div>
              <dt>Submitter</dt>
              <dd>
                {session.name} ({session.blockRoom})
              </dd>
            </div>
            <div>
              <dt>Roll number</dt>
              <dd className="num">{session.rollNumber}</dd>
            </div>
            <div>
              <dt>Timestamp</dt>
              <dd className="num">{submissionTime}</dd>
            </div>
          </dl>

          <div className="actions">
            <Link href="/feedback" className="btn btn-primary">
              Submit another complaint
            </Link>
            <Link href="/" className="btn">
              Home
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
