import { redirect } from "next/navigation";
import { getBoarderSession } from "@/lib/auth";
import { logoutBoarderAction } from "@/actions/boarder-auth";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq } from "drizzle-orm";
import { computeYearOfStudy } from "@/lib/date-utils";
import { isGalaDinnerDate, getAvailableMeals } from "@/lib/gala";
import { TopBar } from "@/components/TopBar";
import { ComplaintForm } from "./ComplaintForm";

export const dynamic = "force-dynamic";

export default async function FeedbackPage() {
  const session = await getBoarderSession();
  if (!session) {
    redirect("/login");
  }

  // Fetch student to ensure fresh year of study & course info
  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.id, session.studentId))
    .limit(1);

  const yearOfJoining = student?.yearOfJoining ?? 2024;
  const { label: yearLabel } = computeYearOfStudy(yearOfJoining);
  const course = student?.course ?? "B.Tech";

  const isGalaDay = await isGalaDinnerDate();
  const mealOptions = getAvailableMeals(isGalaDay);

  return (
    <>
      <TopBar
        area="Mess complaint portal"
        links={[{ href: "/", label: "Home" }, { href: "/canteen", label: "Canteen", plain: true }]}
        logout={logoutBoarderAction}
      />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <div>
              <h1>New complaint</h1>
              <p>Goes to the Services Managing Committee (SMC) for review.</p>
            </div>
          </div>

          <div className="split">
            <section className="card" aria-labelledby="complaint-title">
              <div className="card-head">
                <h2 id="complaint-title">New complaint submission</h2>
              </div>
              <ComplaintForm mealOptions={mealOptions} isGalaDay={isGalaDay} />
            </section>

            <section className="panel" aria-labelledby="boarder-title">
              <div className="card-head">
                <h2 id="boarder-title">Boarder details</h2>
                <span className="tag">Read only</span>
              </div>
              <dl className="kv">
                <div>
                  <dt>Name</dt>
                  <dd>{session.name}</dd>
                </div>
                <div>
                  <dt>Roll number</dt>
                  <dd className="num">{session.rollNumber}</dd>
                </div>
                <div>
                  <dt>Room</dt>
                  <dd>{session.blockRoom}</dd>
                </div>
                <div>
                  <dt>Year of study</dt>
                  <dd>{yearLabel}</dd>
                </div>
                <div>
                  <dt>Course</dt>
                  <dd>{course}</dd>
                </div>
              </dl>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
