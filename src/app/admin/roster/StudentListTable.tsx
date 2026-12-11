"use client";

import { useState } from "react";
import type { Student } from "@/db/schema";
import { computeYearOfStudy } from "@/lib/date-utils";
import { StudentEditModal } from "./StudentEditModal";

interface StudentListTableProps {
  students: Student[];
}

export function StudentListTable({ students }: StudentListTableProps) {
  const [search, setSearch] = useState("");
  const [selectedBlock, setSelectedBlock] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);

  const filtered = students.filter((s) => {
    const matchesSearch =
      !search ||
      s.rollNumber.toLowerCase().includes(search.toLowerCase()) ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.roomNumber.toLowerCase().includes(search.toLowerCase());

    const matchesBlock =
      selectedBlock === "all" || s.block === selectedBlock;

    const matchesStatus =
      selectedStatus === "all" ||
      (selectedStatus === "active" && s.isActive) ||
      (selectedStatus === "inactive" && !s.isActive);

    return matchesSearch && matchesBlock && matchesStatus;
  });

  return (
    <div className="card">
      <div className="card-head">
        <h2>
          Registered boarders ({filtered.length} of {students.length})
        </h2>
      </div>

      <div className="stack">
        {/* Search and filter controls */}
        <div className="row">
          <div className="field" style={{ flex: "1 1 16rem" }}>
            <label htmlFor="roster-search" className="visually-hidden">
              Search roll, name, room
            </label>
            <input
              id="roster-search"
              type="text"
              placeholder="Search roll, name, room..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="row" role="group" aria-labelledby="roster-block-label">
            <span id="roster-block-label" className="label">Block</span>
            {["all", "A", "B", "C", "D"].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setSelectedBlock(b)}
                aria-pressed={selectedBlock === b}
                className={selectedBlock === b ? "btn btn-ink btn-sm" : "btn btn-sm"}
              >
                {b === "all" ? "All" : b}
              </button>
            ))}
          </div>

          <div className="row" role="group" aria-labelledby="roster-status-label">
            <span id="roster-status-label" className="label">Status</span>
            {[
              { id: "all", label: "All" },
              { id: "active", label: "Active" },
              { id: "inactive", label: "Inactive" },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStatus(st.id)}
                aria-pressed={selectedStatus === st.id}
                className={selectedStatus === st.id ? "btn btn-ink btn-sm" : "btn btn-sm"}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        {filtered.length === 0 ? (
          <div className="empty">No boarders match current search/filter criteria.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Roll no</th>
                  <th scope="col">Name</th>
                  <th scope="col">Block-room</th>
                  <th scope="col">Course</th>
                  <th scope="col">Year of study</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const yearInfo = computeYearOfStudy(s.yearOfJoining);

                  return (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.rollNumber}</strong>
                      </td>
                      <td>{s.name}</td>
                      <td className="nowrap">
                        {s.block}-{s.roomNumber}
                      </td>
                      <td>{s.course}</td>
                      <td>
                        {yearInfo.isFlagged ? (
                          <span className="tag tag-error">{yearInfo.label}</span>
                        ) : (
                          yearInfo.label
                        )}
                      </td>
                      <td>
                        {s.isActive ? (
                          <span className="tag tag-lime">Active</span>
                        ) : (
                          <span className="tag tag-error">Inactive</span>
                        )}
                      </td>
                      <td className="right">
                        <button
                          type="button"
                          onClick={() => setEditingStudent(s)}
                          className="btn btn-sm"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editingStudent && (
        <StudentEditModal
          student={editingStudent}
          onClose={() => setEditingStudent(null)}
        />
      )}
    </div>
  );
}
