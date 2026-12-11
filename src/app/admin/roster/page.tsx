import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/db";
import { students } from "@/db/schema";
import { asc } from "drizzle-orm";
import { AdminNav } from "../AdminNav";
import { RosterUploadForm } from "./RosterUploadForm";
import { StudentListTable } from "./StudentListTable";

export const dynamic = "force-dynamic";

export default async function AdminRosterPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const allStudents = await db
    .select()
    .from(students)
    .orderBy(asc(students.block), asc(students.roomNumber));

  return (
    <>
      <AdminNav currentPath="/admin/roster" session={session} />
      <main id="main" className="page">
        <div className="wrap">
          <div className="page-head">
            <div>
              <h1>Roster management</h1>
            </div>
          </div>

          <div className="stack-l">
            {/* Bulk upload and preview */}
            <RosterUploadForm />

            {/* Student list */}
            <StudentListTable students={allStudents} />
          </div>
        </div>
      </main>
    </>
  );
}
