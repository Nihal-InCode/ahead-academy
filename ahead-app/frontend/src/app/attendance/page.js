"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import {
  getClasses,
  getStudents,
  getDailyAttendanceDetails,
  getDailyReport,
  updateDailyAttendance,
  markAttendance,
  trackEvent,
} from "@/lib/api";
import { useLoading } from "@/context/LoadingContext";
import { playSound } from "@/lib/sound";
import PencilLoader from "@/components/PencilLoader";
import AppHeader from "@/components/AppHeader";

const getIstToday = () => {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
};

const formatDisplayDate = (dateStr) => {
  try {
    const [y, m, dd] = dateStr.split("-").map(Number);
    const date = new Date(y, m - 1, dd);
    return date.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  } catch {
    return dateStr;
  }
};

const getClassSubjectOptions = async (className) => {
  const response = await getStudents(className);
  const roster = Array.isArray(response) ? response : (response?.data || []);
  const subjectsByName = new Map();

  roster.forEach((student) => {
    (Array.isArray(student.subjects) ? student.subjects : []).forEach((subject) => {
      const name = String(typeof subject === "string" ? subject : subject?.name || "").trim();
      if (name && !subjectsByName.has(name.toLowerCase())) {
        subjectsByName.set(name.toLowerCase(), { id: subject?.id || name, name });
      }
    });
  });

  return [...subjectsByName.values()].sort((a, b) => a.name.localeCompare(b.name));
};

// 3-state toggle: Online → Offline → Absent
const STATUS_CYCLE = ["present_online", "present_offline", "absent"];

const statusConfig = {
  present_online: {
    label: "Online",
    color: "bg-blue-600",
    text: "text-blue-700",
    bg: "bg-blue-50",
    border: "border-blue-200",
    tagBg: "bg-blue-600 text-white shadow-sm shadow-blue-200",
  },
  present_offline: {
    label: "Offline",
    color: "bg-emerald-600",
    text: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    tagBg: "bg-emerald-600 text-white shadow-sm shadow-emerald-200",
  },
  absent: {
    label: "Absent",
    color: "bg-rose-600",
    text: "text-rose-600",
    bg: "bg-rose-50",
    border: "border-rose-200",
    tagBg: "bg-rose-500 text-white shadow-sm shadow-rose-200",
  },
};

function ConfirmationModal({ date, groups, onGoHome, onClose }) {
  const totalAbsent = groups.reduce((total, group) => total + group.absentees.length, 0);
  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-300">
        {/* Header with Title and Close (✕) Button */}
        <div
          className="p-5 flex-shrink-0 relative overflow-hidden text-white"
          style={{ background: "linear-gradient(135deg, #082231 0%, #063a43 100%)" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-emerald-400 font-bold text-xs uppercase tracking-wider block mb-1">
                Saved Successfully
              </span>
              <h2 className="text-xl font-black text-white">Attendance saved</h2>
              <p className="text-xs text-teal-200/80 font-medium mt-0.5">
                {formatDisplayDate(date)} • {groups.length} classes saved
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 text-white flex items-center justify-center transition-all shrink-0 text-sm font-bold"
              title="Close popup"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Summary List */}
        <div className="overflow-y-auto flex-1 p-4 space-y-3">
          {totalAbsent === 0 ? <p className="rounded-2xl bg-emerald-50 p-4 text-center text-sm font-bold text-emerald-800">No absentees across these classes.</p> : groups.filter((group) => group.absentees.length > 0).map((group) => (
            <section key={group.id} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <div><h3 className="text-sm font-black text-slate-900">{group.className}</h3><p className="text-[10px] font-bold text-slate-500">{group.subject}</p></div>
                <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-black text-rose-700">{group.absentees.length} absent</span>
              </div>
              <div className="overflow-hidden rounded-2xl border border-rose-200 bg-rose-50 divide-y divide-rose-100">
                {group.absentees.map((student) => <div key={student.id} className="flex items-center gap-2.5 px-3.5 py-2.5"><span className="rounded-lg border border-rose-100 bg-white px-2 py-0.5 font-mono text-xs font-bold text-slate-800">{student.rollNo}</span><p className="truncate text-xs font-bold text-slate-900">{student.name}</p></div>)}
              </div>
            </section>
          ))}
        </div>

        {/* Action Button: Above BottomNav with Safe Padding */}
        <div className="p-4 pb-6 sm:pb-4 border-t border-slate-100 flex-shrink-0 bg-slate-50">
          <button
            onClick={onGoHome}
            className="w-full py-3.5 rounded-2xl font-black text-sm bg-teal-600 text-white hover:bg-teal-700 transition-all active:scale-95 shadow-md shadow-teal-200"
          >
            Done • Return to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AttendancePage() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showLoader, hideLoader } = useLoading();

  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState("");
  const [subjects, setSubjects] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [subjectsLoading, setSubjectsLoading] = useState(false);
  const [students, setStudents] = useState([]);
  const [date, setDate] = useState(getIstToday());
  const [setupClassNames, setSetupClassNames] = useState([]);
  const [setupSubjectAssignments, setSetupSubjectAssignments] = useState({});
  const [setupSubjectsByClass, setSetupSubjectsByClass] = useState({});
  const [setupSubjectsLoadingFor, setSetupSubjectsLoadingFor] = useState("");
  const subjectsRequestRef = useRef(0);
  const [attendance, setAttendance] = useState({});
  const [attendanceGroups, setAttendanceGroups] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState("");
  const [addingSubjectClasses, setAddingSubjectClasses] = useState([]);
  const [setupMode, setSetupMode] = useState(true);
  const [editingAttendance, setEditingAttendance] = useState(false);
  const [setupStep, setSetupStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmationData, setConfirmationData] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [inlineSetupClasses, setInlineSetupClasses] = useState([]);
  const [submitSummary, setSubmitSummary] = useState([]);
  const [attendanceSessionDate, setAttendanceSessionDate] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const loadAttendanceSession = async () => {
      let saved;
      try {
        saved = JSON.parse(localStorage.getItem("ahead-attendance-session") || sessionStorage.getItem("ahead-attendance-session") || "null");
      } catch {
        sessionStorage.removeItem("ahead-attendance-session");
      }
      const today = getIstToday();
      const cachedSession = saved?.date === today && Array.isArray(saved.groups) && saved.groups.length ? saved : null;
      const selectedDate = cachedSession?.date || today;
      const groupsFromDb = await Promise.all((cachedSession?.groups || []).map(async (group) => {
        try {
          const response = await getDailyAttendanceDetails(group.className, group.subject, selectedDate);
          const records = Array.isArray(response) ? response : (response?.data || []);
          if (!records.length) return { ...group, saved: false };
          const attendanceFromDb = { ...group.attendance };
          records.forEach((record) => {
            attendanceFromDb[record.studentId] = record.status === "P"
              ? record.learningMode === "Online" ? "present_online" : "present_offline"
              : "absent";
          });
          return { ...group, students: records.map((record) => ({ id: record.studentId, rollNo: record.rollNo, name: record.name })), attendance: attendanceFromDb, saved: true };
        } catch {
          return group;
        }
      }));
      if (!groupsFromDb.some((group) => group.saved) && !cachedSession) {
        try {
          const report = await getDailyReport(today);
          const discovered = await Promise.all(report.flatMap((entry) => {
            const className = entry.class || entry.className;
            const subjectEntries = Array.isArray(entry.subjects) ? entry.subjects : [];
            return subjectEntries.map(async (subjectEntry) => {
              const subject = subjectEntry.subject || subjectEntry.name || "General";
              const response = await getDailyAttendanceDetails(className, subject, today);
              const records = Array.isArray(response) ? response : (response?.data || []);
              if (!records.length) return null;
              const studentsForGroup = records.map((record) => ({ id: record.studentId, rollNo: record.rollNo, name: record.name, learningMode: record.learningMode }));
              const attendanceForGroup = Object.fromEntries(records.map((record) => [record.studentId, record.status === "P"
                ? record.learningMode === "Online" ? "present_online" : "present_offline"
                : "absent"]));
              return { id: `${className}::${subject}`, className, subject, students: studentsForGroup, attendance: attendanceForGroup, saved: true, dirty: false };
            });
          }));
          groupsFromDb.push(...discovered.filter(Boolean));
        } catch {
          // A temporary report failure should not prevent attendance setup.
        }
      }
      const uniqueGroups = [...new Map(groupsFromDb.map((group) => [group.id, group])).values()];
      if (!uniqueGroups.length) return;
      const active = uniqueGroups.find((group) => group.id === cachedSession?.activeGroupId) || uniqueGroups[0];
      setDate(selectedDate);
      setAttendanceSessionDate(selectedDate);
      setAttendanceGroups(uniqueGroups);
      setActiveGroupId(active.id);
      setSelectedClass(active.className);
      setSelectedSubject(active.subject);
      setStudents(active.students || []);
      setAttendance(active.attendance || {});
      const isSubmittedToday = selectedDate === today && uniqueGroups.every((group) => group.saved);
      setSetupMode(isSubmittedToday);
      setSubmitted(isSubmittedToday);
      setSetupStep(1);
      if (isSubmittedToday) {
        setSubmitSummary(uniqueGroups.map((group) => ({ id: group.id, className: group.className, subject: group.subject, absentees: group.students.filter((student) => group.attendance[student.id] === "absent") })));
      }
    };
    loadAttendanceSession();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!attendanceGroups.length || setupMode || attendanceSessionDate !== getIstToday()) return;
    const sessionSnapshot = JSON.stringify({
      date,
      activeGroupId,
      groups: attendanceGroups,
      submitted,
      savedAt: Date.now(),
    });
    sessionStorage.setItem("ahead-attendance-session", sessionSnapshot);
    localStorage.setItem("ahead-attendance-session", sessionSnapshot);
  }, [date, activeGroupId, attendanceGroups, setupMode, submitted, attendanceSessionDate]);

  useEffect(() => {
    if (user && (user.role === "Guest" || String(user.username || "").toLowerCase() === "guest")) {
      router.replace("/reports");
      return;
    }
    if (user && user.role !== "admin" && (user.is_teacher === 0 || user.is_teacher === false)) {
      router.push("/");
    }
  }, [user, router]);

  const loadSubjectsForClass = useCallback(async (className) => {
    const requestId = ++subjectsRequestRef.current;
    if (!className) {
      setSubjects([]);
      setSelectedSubject("");
      setStudents([]);
      setAttendance({});
      setSubjectsLoading(false);
      return [];
    }
    setSubjectsLoading(true);
    setSubjects([]);
    try {
      const classSubjects = await getClassSubjectOptions(className);
      if (subjectsRequestRef.current === requestId) setSubjects(classSubjects);
      return classSubjects;
    } catch {
      if (subjectsRequestRef.current === requestId) setSubjects([]);
      return [];
    } finally {
      if (subjectsRequestRef.current === requestId) setSubjectsLoading(false);
    }
  }, []);

  const fetchStudents = useCallback(async (className, subjectName, forDate) => {
    if (!className || !subjectName) {
      setStudents([]);
      setAttendance({});
      return;
    }
    setLoading(true);
    setError("");
    try {
      showLoader(`Loading ${subjectName} students...`);
      const data = await getStudents(className, subjectName, forDate || date);
      const studentList = Array.isArray(data) ? data : (data?.data || []);
      setStudents(studentList);

      // Default attendance: follow student's current learningMode or Offline
      const initial = {};
      studentList.forEach((s) => {
        initial[s.id] = (s.learningMode === "Online" || s.learning_mode === "Online")
          ? "present_online"
          : "present_offline";
      });
      setAttendance(initial);
    } catch {
      setError(`Failed to load students for ${className} • ${subjectName}`);
    } finally {
      setLoading(false);
      hideLoader();
    }
  }, [date, showLoader, hideLoader]);

  const loadClasses = useCallback(async () => {
    try {
      setLoading(true);
      showLoader("Loading classes...");
      const res = await getClasses();
      const rawList = Array.isArray(res) ? res : (res?.data || []);
      const list = rawList.filter((c) => c.is_active !== false);
      setClasses(list);

      // Check if URL params passed
      const urlClassId = searchParams?.get("classId");
      const urlSubject = searchParams?.get("subject");
      const urlDate = searchParams?.get("date");
      if (urlDate) setDate(urlDate);

      if (urlClassId) {
        const found = list.find((c) => c.name === urlClassId);
        if (found) {
          setSelectedClass(found.name);
          const subjList = await loadSubjectsForClass(found.name);
          if (urlSubject && subjList.some((s) => s.name.toLowerCase() === urlSubject.toLowerCase())) {
            const matchedSubj = subjList.find((s) => s.name.toLowerCase() === urlSubject.toLowerCase());
            setSelectedSubject(matchedSubj.name);
            await fetchStudents(found.name, matchedSubj.name, urlDate || date);
            setSetupMode(false);
          }
        }
      } else {
        setSelectedClass("");
        setSelectedSubject("");
        setStudents([]);
        setAttendance({});
      }
    } catch {
      setError("Failed to load classes.");
    } finally {
      setLoading(false);
      hideLoader();
    }
  }, [searchParams, date, loadSubjectsForClass, fetchStudents, showLoader, hideLoader]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const handleClassChange = async (clsName) => {
    setSelectedClass(clsName);
    setSelectedSubject("");
    setStudents([]);
    setAttendance({});
    if (clsName) {
      await loadSubjectsForClass(clsName);
    } else {
      setSubjects([]);
    }
  };

  const addAttendanceGroup = async () => {
    if (!setupClassNames.length || setupClassNames.some((className) => !setupSubjectAssignments[className])) return;
    setError("");
    try {
      const newGroups = setupClassNames.flatMap((className) => {
        const subject = String(setupSubjectAssignments[className] || "").trim();
        const alreadySaved = attendanceGroups.some((group) =>
          group.saved &&
          group.className.toLowerCase() === className.toLowerCase() &&
          group.subject.trim().toLowerCase() === subject.toLowerCase()
        );
        return subject && !alreadySaved ? [{ className, subject }] : [];
      });
      if (!newGroups.length) {
        setError("Choose a subject that has not already been marked for this class.");
        return;
      }
      showLoader("Loading selected attendance rosters...");
      const groups = await Promise.all(newGroups.map(async ({ className, subject }) => {
        const response = await getStudents(className, subject, date);
        const groupStudents = Array.isArray(response) ? response : (response?.data || []);
        const groupAttendance = {};
        groupStudents.forEach((student) => {
          groupAttendance[student.id] = (student.learningMode === "Online" || student.learning_mode === "Online") ? "present_online" : "present_offline";
        });
        return { id: `${className}::${subject}`, className, subject, students: groupStudents, attendance: groupAttendance, saved: false };
      }));
      setAddingSubjectClasses([...new Set(groups.map((group) => group.className))]);
      setAttendanceGroups((previous) => [...previous, ...groups]);
      setActiveGroupId(groups[0]?.id || "");
      setSelectedClass(groups[0]?.className || "");
      setSelectedSubject(groups[0]?.subject || "");
      setStudents(groups[0]?.students || []);
      setAttendance(groups[0]?.attendance || {});
      setAttendanceSessionDate(date);
      setInlineSetupClasses([]);
      setSetupMode(false);
      setSetupStep(1);
      setSubmitted(false);
    } catch (err) {
      setError(`Failed to load selected attendance rosters: ${err.message}`);
    } finally {
      hideLoader();
    }
  };

  const startAddingGroup = () => {
    setInlineSetupClasses([]);
    setEditingAttendance(false);
    setAddingSubjectClasses([]);
    setSetupMode(true);
    setSetupStep(1);
    setSetupClassNames(attendanceGroups.map((group) => group.className));
    setSetupSubjectAssignments(Object.fromEntries(attendanceGroups.map((group) => [group.className, group.subject])));
    setSetupSubjectsByClass({});
    setError("");
  };

  const editAttendanceGroups = () => {
    setInlineSetupClasses([]);
    setEditingAttendance(true);
    setAddingSubjectClasses([]);
    setSubmitted(false);
    setSetupMode(false);
    const firstGroup = attendanceGroups[0];
    if (firstGroup) activateGroup(firstGroup);
  };

  const handleSetupClassesChange = async (classNames) => {
    setSetupClassNames(classNames);
    setSetupSubjectAssignments((previous) => Object.fromEntries(classNames.map((className) => [className, previous[className] || ""])));
    const classesNeedingSubjects = classNames.filter((className) => !setupSubjectsByClass[className]);
    if (!classesNeedingSubjects.length) return;
    setSetupSubjectsLoadingFor(classesNeedingSubjects[0]);
    try {
      const responses = await Promise.all(classesNeedingSubjects.map(async (className) => {
        return [className, await getClassSubjectOptions(className)];
      }));
      const parsed = Object.fromEntries(responses);
      setSetupSubjectsByClass((previous) => ({ ...previous, ...parsed }));
    } catch (err) {
      setError(`Failed to load subjects for selected classes: ${err.message}`);
    } finally {
      setSetupSubjectsLoadingFor("");
    }
  };

  const startAddingNewSubject = (className) => {
    setInlineSetupClasses([]);
    setEditingAttendance(false);
    setAddingSubjectClasses([className]);
    setSubmitted(false);
    setSetupMode(true);
    setSetupStep(2);
    setSetupClassNames([className]);
    setSetupSubjectAssignments({ [className]: "" });
    setError("");
    handleSetupClassesChange([className]);
  };

  const toggleUnmarkedClassSelection = (className) => {
    const nextClasses = inlineSetupClasses.includes(className)
      ? inlineSetupClasses.filter((name) => name !== className)
      : [...inlineSetupClasses, className];
    setEditingAttendance(false);
    setInlineSetupClasses(nextClasses);
    setAddingSubjectClasses(nextClasses);
    setSetupMode(nextClasses.length > 0);
    setSetupStep(2);
    setError("");
    handleSetupClassesChange(nextClasses);
  };

  const activateGroup = (group) => {
    setActiveGroupId(group.id);
    setSelectedClass(group.className);
    setSelectedSubject(group.subject);
    setStudents(group.students);
    setAttendance(group.attendance);
    setError("");
  };

  const removeAttendanceGroup = (groupId) => {
    const remaining = attendanceGroups.filter((group) => group.id !== groupId);
    setAttendanceGroups(remaining);
    if (activeGroupId === groupId) {
      if (remaining.length) activateGroup(remaining[0]);
      else {
        setActiveGroupId("");
        setSelectedClass("");
        setSelectedSubject("");
        setStudents([]);
        setAttendance({});
        setSetupMode(true);
        setSetupStep(1);
        if (typeof window !== "undefined") {
          sessionStorage.removeItem("ahead-attendance-session");
          localStorage.removeItem("ahead-attendance-session");
        }
      }
    }
  };

  const handleSubjectChange = async (subjName) => {
    setSelectedSubject(subjName);
    if (selectedClass && subjName) {
      await fetchStudents(selectedClass, subjName, date);
    } else {
      setStudents([]);
      setAttendance({});
    }
  };

  // Toggle student between Online -> Offline -> Absent
  const toggleStatus = (studentId) => {
    setAttendance((prev) => {
      const current = prev[studentId] || "present_offline";
      const nextIndex = (STATUS_CYCLE.indexOf(current) + 1) % STATUS_CYCLE.length;
      const next = { ...prev, [studentId]: STATUS_CYCLE[nextIndex] };
      if (activeGroupId) setAttendanceGroups((groups) => groups.map((group) => group.id === activeGroupId ? { ...group, attendance: next, dirty: true } : group));
      return next;
    });
  };

  // Batch action: Set all students to a specific status
  const setAllStatus = (targetStatus) => {
    const updated = {};
    students.forEach((s) => {
      updated[s.id] = targetStatus;
    });
    setAttendance(updated);
    if (activeGroupId) setAttendanceGroups((groups) => groups.map((group) => group.id === activeGroupId ? { ...group, attendance: updated, dirty: true } : group));
  };

  const handleSubmit = async () => {
    if (!attendanceGroups.length || submitting) return;
    const pendingGroups = attendanceGroups.filter((group) => !group.saved || group.dirty);
    if (!pendingGroups.length) {
      setError("All selected class attendance is already saved. Tap Edit to make changes.");
      return;
    }
    const emptyGroup = pendingGroups.find((group) => !group.students.length);
    if (emptyGroup) {
      setError(`There are no students to mark for ${emptyGroup.className} • ${emptyGroup.subject}.`);
      return;
    }

    setSubmitting(true);
    showLoader(`Saving attendance for ${pendingGroups.length} classes...`, { vibrate: true });
    setError("");
    try {
      const results = await Promise.all(pendingGroups.map(async (group) => {
        const records = group.students.map((student) => {
          const defaultMode = (student.learningMode === "Online" || student.learning_mode === "Online") ? "present_online" : "present_offline";
          const status = group.attendance[student.id] || defaultMode;
          const isAbsent = status === "absent";
          return {
            studentId: student.id,
            status: isAbsent ? "absent" : (status === "present_online" ? "present_online" : "present_offline"),
            learningMode: isAbsent ? "" : (status === "present_online" ? "Online" : "Offline"),
          };
        });
        try {
          const response = group.saved
            ? await updateDailyAttendance(group.className, group.subject, date, records)
            : await markAttendance({ classId: group.className, subject: group.subject, date, records });
          if (!response?.success) throw new Error(response?.error || response?.message || "Save failed");
          trackEvent("Marked attendance", `${group.className} - ${group.subject}`);
          return { ...group, saved: true, dirty: false, submitError: "" };
        } catch (err) {
          return { ...group, submitError: err.message || "Save failed" };
        }
      }));

      const succeeded = results.filter((group) => group.saved);
      const failed = results.filter((group) => !group.saved);
      const allGroups = attendanceGroups.map((group) => results.find((result) => result.id === group.id) || group);
      setAttendanceGroups(allGroups);
      if (succeeded.length) playSound("attendanceSuccess");
      if (failed.length) {
        playSound("attendanceError");
        setError(`Saved ${succeeded.length} class${succeeded.length === 1 ? "" : "es"}; could not save ${failed.map((group) => `${group.className} (${group.submitError})`).join(", ")}. Tap Submit again to retry only the unsaved classes.`);
      } else {
        const summary = allGroups.map((group) => ({
          id: group.id,
          className: group.className,
          subject: group.subject,
          absentees: group.students.filter((student) => group.attendance[student.id] === "absent"),
        }));
        setSubmitSummary(summary);
        setAttendanceSessionDate(date);
        setSubmitted(true);
        setShowConfirm(true);
      }
    } finally {
      setSubmitting(false);
      hideLoader();
    }
  };

  // Summary counts
  const counts = { present_online: 0, present_offline: 0, absent: 0 };
  students.forEach((s) => {
    const defaultMode = (s.learningMode === "Online" || s.learning_mode === "Online")
      ? "present_online"
      : "present_offline";
    const st = attendance[s.id] || defaultMode;
    if (counts[st] !== undefined) counts[st]++;
  });

  if (loading && classes.length === 0) return <PencilLoader />;

  const classesWithoutAttendance = classes.filter((item) =>
    !attendanceGroups.some((group) => group.className === item.name && group.saved)
  );
  const visibleAttendanceGroups = addingSubjectClasses.length
    ? attendanceGroups.filter((group) =>
        addingSubjectClasses.some((className) => className.toLowerCase() === group.className.toLowerCase()) && !group.saved
      )
    : attendanceGroups;
  const setupCardColors = [
    "border-sky-200 bg-sky-50/70",
    "border-violet-200 bg-violet-50/70",
    "border-amber-200 bg-amber-50/70",
    "border-rose-200 bg-rose-50/70",
    "border-emerald-200 bg-emerald-50/70",
    "border-indigo-200 bg-indigo-50/70",
  ];

  return (
    <div className="min-h-screen bg-slate-50 font-sans pb-32">
      {/* ── UNIFIED APP HEADER ── */}
      <AppHeader
        title="Attendance"
        subtitle={
          selectedClass && selectedSubject
            ? `${selectedClass} • ${selectedSubject}`
            : selectedClass
            ? selectedClass
            : "AHEAD"
        }
        showBack={true}
        onBack={() => router.push("/")}
        date={formatDisplayDate(date)}
        maxWidth="max-w-2xl sm:max-w-3xl"
      />

      <div className="w-full max-w-2xl sm:max-w-3xl mx-auto px-3.5 sm:px-6 py-4 space-y-4">
        {error && (
          <div className="p-3.5 bg-rose-50 text-rose-700 rounded-2xl text-xs font-bold border border-rose-200 flex items-center justify-between animate-in fade-in">
            <span>{error}</span>
            <button onClick={() => setError("")} className="p-1 text-rose-400 hover:text-rose-600">✕</button>
          </div>
        )}

        {/* ── CLASS, SUBJECT & DATE SELECTION CARD ── */}
        {!submitted && !editingAttendance && <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/80 shadow-xs">
          {setupMode ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Setup step {setupStep} of 2</p>
                  <h3 className="mt-1 text-sm font-black text-slate-900">{setupStep === 1 ? "Choose classes" : "Choose a subject for each class"}</h3>
                </div>
                {setupStep === 2 && <button type="button" onClick={() => setSetupStep(1)} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-black text-slate-600">Back</button>}
              </div>

              {setupStep === 1 ? (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {classes.map((item) => {
                      const isSelected = setupClassNames.includes(item.name);
                      const isLocked = attendanceGroups.some((group) => group.className === item.name);
                      return <button key={item.name} type="button" aria-pressed={isSelected} onClick={() => {
                        if (isLocked) return;
                        const next = isSelected ? setupClassNames.filter((name) => name !== item.name) : [...setupClassNames, item.name];
                        handleSetupClassesChange(next);
                      }} className={`min-h-16 rounded-2xl border px-3 py-3 text-left text-sm font-black transition-all ${isLocked ? "cursor-not-allowed border-teal-500 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20" : isSelected ? "border-teal-500 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20" : "border-slate-200 bg-white text-slate-700 hover:border-teal-200"}`}>
                        <span className="flex items-center justify-between gap-2"><span>{item.name}</span><span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${isSelected ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-400"}`}>{isLocked ? "🔒" : isSelected ? "✓" : "+"}</span></span>
                      </button>;
                    })}
                  </div>
                  {attendanceGroups.length > 0 && <p className="text-[11px] font-medium text-slate-500">Saved classes stay selected. Choose additional classes to add another attendance group.</p>}
                  <button type="button" onClick={() => setSetupStep(2)} disabled={!setupClassNames.length} className="w-full rounded-xl bg-teal-600 px-4 py-3 text-xs font-black text-white disabled:opacity-50">Done · Choose subjects for {setupClassNames.length} {setupClassNames.length === 1 ? "class" : "classes"}</button>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    {setupClassNames.map((className, index) => (
                      <div key={className} className={`rounded-2xl border p-3 ${setupCardColors[index % setupCardColors.length]}`}>
                        <p className="mb-2 text-xs font-black text-slate-800">{className}</p>
                        <select value={setupSubjectAssignments[className] || ""} disabled={!setupSubjectsByClass[className]} onChange={(event) => setSetupSubjectAssignments((previous) => ({ ...previous, [className]: event.target.value }))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold text-slate-800 disabled:opacity-50">
                          <option value="">
                            {setupSubjectsLoadingFor
                              ? "Loading subjects..."
                              : setupSubjectsByClass[className]?.length
                              ? "Select subject"
                              : "No subjects assigned to this class"}
                          </option>
                          {(setupSubjectsByClass[className] || []).map((subject) => {
                            const alreadySaved = attendanceGroups.some((group) =>
                              group.saved &&
                              group.className.toLowerCase() === className.toLowerCase() &&
                              group.subject.trim().toLowerCase() === subject.name.trim().toLowerCase()
                            );
                            return (
                              <option key={subject.id} value={subject.name} disabled={alreadySaved}>
                                {alreadySaved ? `${subject.name} (Already marked)` : subject.name}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">Attendance Date</label>
                      <input type="date" value={date} max={getIstToday()} onChange={(event) => setDate(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-100/70 px-3 py-2.5 text-xs font-bold text-slate-800" />
                    </div>
                    <button type="button" onClick={addAttendanceGroup} disabled={!setupClassNames.length || setupClassNames.some((className) => !setupSubjectAssignments[className]) || Boolean(setupSubjectsLoadingFor)} className="rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white hover:bg-teal-700 disabled:opacity-50">Done · Start attendance</button>
                  </div>
                </>
              )}
            </div>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            {/* 1. Class Batch */}
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                1. Select Class
              </label>
              <select
                value={selectedClass}
                onChange={(e) => handleClassChange(e.target.value)}
                className="w-full bg-slate-100/70 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all cursor-pointer"
              >
                <option value="">Select Class</option>
                {classes.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Subject Dropdown (DROPDOWN SELECTION ONLY - NO CHIPS/DUPLICATES) */}
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                2. Select Subject
              </label>
              <select
                value={selectedSubject}
                disabled={!selectedClass || subjectsLoading}
                onChange={(e) => handleSubjectChange(e.target.value)}
                className="w-full bg-slate-100/70 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                <option value="">
                  {!selectedClass
                    ? "← Select Class first"
                    : subjectsLoading
                    ? "Loading subjects..."
                    : subjects.length === 0
                    ? "No subjects assigned to this class"
                    : "Select Subject"}
                </option>
                {subjects.map((s) => (
                  <option key={s.id || s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Attendance Date */}
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                3. Attendance Date
              </label>
              <input
                type="date"
                value={date}
                max={getIstToday()}
                onChange={async (e) => {
                  const newDate = e.target.value;
                  setDate(newDate);
                  if (attendanceGroups.length) {
                    setAttendanceGroups((groups) => groups.map((group) => ({ ...group, saved: false })));
                    const refreshedGroups = await Promise.all(attendanceGroups.map(async (group) => {
                      const response = await getStudents(group.className, group.subject, newDate);
                      const refreshedStudents = Array.isArray(response) ? response : (response?.data || []);
                      const refreshedAttendance = {};
                      refreshedStudents.forEach((student) => {
                        const previous = group.attendance[student.id];
                        refreshedAttendance[student.id] = previous || ((student.learningMode === "Online" || student.learning_mode === "Online") ? "present_online" : "present_offline");
                      });
                      return { ...group, students: refreshedStudents, attendance: refreshedAttendance, saved: false };
                    }));
                    setAttendanceGroups(refreshedGroups);
                    const active = refreshedGroups.find((group) => group.id === activeGroupId);
                    if (active) { setStudents(active.students); setAttendance(active.attendance); }
                  } else if (selectedClass && selectedSubject) {
                    fetchStudents(selectedClass, selectedSubject, newDate);
                  }
                }}
                className="w-full bg-slate-100/70 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all cursor-pointer"
              />
            </div>
          </div>
          )}
        </div>}

        {/* ── EMPTY STATES ── */}
          {visibleAttendanceGroups.length > 0 && !submitted && !setupMode && (
          <div className="sticky top-2 z-20 -mx-1 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-md backdrop-blur">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Attendance groups</span>
              {!setupMode && <button type="button" onClick={startAddingGroup} className="rounded-lg bg-teal-50 px-2.5 py-1.5 text-[10px] font-black text-teal-800">+ Add group</button>}
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
                {visibleAttendanceGroups.map((group) => (
                <div key={group.id} className={`flex shrink-0 items-center rounded-xl border ${activeGroupId === group.id ? "border-teal-500 bg-teal-50" : "border-slate-200 bg-white"}`}>
                  <button type="button" onClick={() => activateGroup(group)} className="flex min-w-[120px] flex-col items-start px-3 py-2 text-left">
                    <span className="max-w-[150px] truncate text-xs font-black text-slate-800">{group.className}</span>
                    <span className="max-w-[150px] truncate text-[10px] font-bold text-slate-500">{group.subject} · {group.students.length} students</span>
                    <span className={`mt-1 text-[9px] font-black uppercase ${group.saved ? "text-emerald-700" : "text-amber-700"}`}>{group.saved ? "Saved" : "Not saved"}</span>
                  </button>
                  <button type="button" aria-label={`Remove ${group.className} ${group.subject}`} onClick={() => removeAttendanceGroup(group.id)} className="px-2 text-slate-400 hover:text-rose-600">×</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {submitted && attendanceSessionDate === getIstToday() ? (
          <div className="rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-xl text-emerald-700">✓</div>
            <h2 className="text-base font-black text-slate-900">Attendance submitted</h2>
            <p className="mt-1 text-xs text-slate-500">Saved for {attendanceGroups.length} {attendanceGroups.length === 1 ? "class" : "classes"} on {formatDisplayDate(date)}.</p>
            <div className="mt-4 space-y-2 text-left">
              {attendanceGroups.map((group) => (
                <div key={group.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                  <div><p className="text-xs font-black text-slate-800">{group.className}</p><p className="text-[10px] font-bold text-slate-500">{group.subject}</p></div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[9px] font-black uppercase text-emerald-800">Saved</span>
                    <button
                      type="button"
                      onClick={() => startAddingNewSubject(group.className)}
                      aria-label={`Add another subject for ${group.className}`}
                      title={`Mark another subject for ${group.className}`}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-teal-200 bg-white text-base font-black leading-none text-teal-700 shadow-xs hover:bg-teal-50"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" onClick={editAttendanceGroups} className="mt-5 w-full rounded-xl bg-teal-600 px-4 py-3 text-xs font-black text-white hover:bg-teal-700">Edit attendance</button>
            {classesWithoutAttendance.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4 text-left">
                <h3 className="text-xs font-black text-slate-800">Classes without attendance</h3>
                <p className="mt-1 text-[10px] font-medium text-slate-500">Choose a class to start marking attendance.</p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {classesWithoutAttendance.map((item) => {
                    const isActive = inlineSetupClasses.includes(item.name);
                    return (
                      <button
                        key={item.name}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => toggleUnmarkedClassSelection(item.name)}
                        className={`flex min-h-16 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${isActive ? "border-teal-500 bg-teal-50 ring-2 ring-teal-500/20" : "border-slate-200 bg-slate-50 hover:border-teal-300 hover:bg-teal-50"}`}
                      >
                        <span className="truncate text-xs font-black text-slate-800">{item.name}</span>
                        <span aria-hidden="true" className="shrink-0 text-sm font-black text-teal-700">{isActive ? "✓" : "+"}</span>
                      </button>
                    );
                  })}
                </div>
                {inlineSetupClasses.length > 0 && (
                  <div className="mt-3 space-y-3 rounded-2xl border border-teal-200 bg-teal-50/60 p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wider text-teal-700">Set subjects for {inlineSetupClasses.length} {inlineSetupClasses.length === 1 ? "class" : "classes"}</p>
                        <p className="mt-1 text-[10px] font-medium text-slate-500">Choose a subject for each selected class.</p>
                      </div>
                      <button type="button" onClick={() => { setInlineSetupClasses([]); setAddingSubjectClasses([]); setSetupClassNames([]); setSetupSubjectAssignments({}); setSetupMode(false); }} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-black text-slate-500">Cancel</button>
                    </div>
                    <div className="space-y-2">
                      {inlineSetupClasses.map((className, index) => (
                        <div key={className} className={`rounded-xl border p-2.5 ${setupCardColors[index % setupCardColors.length]}`}>
                          <label htmlFor={`inline-subject-${className}`} className="mb-1.5 block text-xs font-black text-slate-800">{className}</label>
                          <select
                            id={`inline-subject-${className}`}
                            value={setupSubjectAssignments[className] || ""}
                            disabled={!setupSubjectsByClass[className]}
                            onChange={(event) => setSetupSubjectAssignments((previous) => ({ ...previous, [className]: event.target.value }))}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 disabled:opacity-50"
                          >
                            <option value="">
                              {setupSubjectsLoadingFor === className
                                ? "Loading subjects..."
                                : setupSubjectsByClass[className]?.length
                                ? "Select subject"
                                : "No subjects assigned to this class"}
                            </option>
                            {(setupSubjectsByClass[className] || []).map((subject) => (
                              <option key={subject.id} value={subject.name}>{subject.name}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                      <div>
                        <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Attendance date</label>
                        <input type="date" value={date} max={getIstToday()} onChange={(event) => setDate(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-800" />
                      </div>
                      <button
                        type="button"
                        onClick={addAttendanceGroup}
                        disabled={inlineSetupClasses.some((className) => !setupSubjectAssignments[className]) || Boolean(setupSubjectsLoadingFor)}
                        className="rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        Start attendance
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : setupMode ? (
          attendanceGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-teal-200 bg-teal-50/60 p-7 text-center">
              <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-xl">👥</div>
              <h3 className="text-sm font-black text-slate-800">Set up today’s attendance groups</h3>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">Add each class and subject that students may arrive from. Then switch between the roster tabs as they come in.</p>
            </div>
          ) : <p className="px-1 text-center text-xs font-bold text-slate-500">Add another class and subject, or tap a roster tab to begin marking.</p>
        ) : !selectedClass ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-slate-200/80 shadow-xs space-y-2">
            <div className="w-12 h-12 bg-teal-50 text-teal-700 rounded-2xl flex items-center justify-center mx-auto">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </div>
            <h3 className="font-black text-slate-800 text-sm">Select Class & Subject</h3>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              Please choose a class and subject above to view the enrolled students and mark attendance.
            </p>
          </div>
        ) : !selectedSubject ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-slate-200/80 shadow-xs space-y-2">
            <div className="w-12 h-12 bg-teal-50 text-teal-700 rounded-2xl flex items-center justify-center mx-auto">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </div>
            <h3 className="font-black text-slate-800 text-sm">
              Select a Subject from the Dropdown
            </h3>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              Please choose a subject in the dropdown above to load the student roster for {selectedClass}.
            </p>
          </div>
        ) : (
          <>
            {/* ── ENROLLED HEADER & 3-PART KPI COUNTER STRIP ── */}
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-black text-slate-700">
                {selectedSubject}
              </span>
              <span className="text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                {students.length} Enrolled
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-blue-50/90 border border-blue-200/80 rounded-2xl p-2.5 text-center shadow-xs">
                <p className="text-xl font-black text-blue-700 leading-none">{counts.present_online}</p>
                <p className="text-[9px] font-black uppercase tracking-wider text-blue-600/80 mt-1">Online</p>
              </div>
              <div className="bg-emerald-50/90 border border-emerald-200/80 rounded-2xl p-2.5 text-center shadow-xs">
                <p className="text-xl font-black text-emerald-700 leading-none">{counts.present_offline}</p>
                <p className="text-[9px] font-black uppercase tracking-wider text-emerald-600/80 mt-1">Offline</p>
              </div>
              <div className="bg-rose-50/90 border border-rose-200/80 rounded-2xl p-2.5 text-center shadow-xs">
                <p className="text-xl font-black text-rose-600 leading-none">{counts.absent}</p>
                <p className="text-[9px] font-black uppercase tracking-wider text-rose-500/80 mt-1">Absent</p>
              </div>
            </div>

            {/* ── QUICK BATCH TOGGLE ACTIONS ── */}
            <div className="flex items-center justify-between gap-1.5 px-0.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Quick Fill:
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setAllStatus("present_online")}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-all active:scale-95"
                >
                  All Online
                </button>
                <button
                  onClick={() => setAllStatus("present_offline")}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-all active:scale-95"
                >
                  All Offline
                </button>
                <button
                  onClick={() => setAllStatus("absent")}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-all active:scale-95"
                >
                  All Absent
                </button>
              </div>
            </div>

            {/* ── STUDENT ATTENDANCE LIST ── */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden divide-y divide-slate-100">
              {students.length === 0 ? (
                <div className="p-8 text-center text-slate-400 font-bold text-xs">
                  No students enrolled in {selectedSubject} for {selectedClass}.
                </div>
              ) : (
                students.map((student) => {
                  const defaultMode = (student.learningMode === "Online" || student.learning_mode === "Online")
                    ? "present_online"
                    : "present_offline";
                  const st = attendance[student.id] || defaultMode;
                  const cfg = statusConfig[st] || statusConfig.present_offline;
                  return (
                    <div
                      key={student.id}
                      className={`p-3 flex items-center justify-between gap-2.5 transition-colors ${
                        st === "absent" ? "bg-rose-50/20" : ""
                      }`}
                    >
                      {/* Left: Roll No + Student Name */}
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200/80 whitespace-nowrap shrink-0">
                          {student.rollNo}
                        </span>
                        <p className="font-black text-slate-900 text-xs sm:text-sm truncate">
                          {student.name}
                        </p>
                      </div>

                      {/* Right: Single Interactive Toggle Pill */}
                      <button
                        onClick={() => toggleStatus(student.id)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all active:scale-90 shrink-0 ${cfg.tagBg}`}
                      >
                        {cfg.label}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* ── PROMINENT SUBMISSION BUTTON ── */}
            {students.length > 0 && (
              <div className="pt-2">
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className={`w-full py-4 rounded-2xl text-sm font-black transition-all active:scale-[0.98] shadow-lg ${
                    submitting
                      ? "bg-slate-300 text-slate-500 shadow-none cursor-not-allowed"
                      : "bg-teal-600 hover:bg-teal-700 text-white shadow-teal-200"
                  }`}
                >
                  {submitting ? "Saving all classes..." : `Submit all classes · ${attendanceGroups.length}`}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <ConfirmationModal
          date={date}
          groups={submitSummary}
          onGoHome={() => { setShowConfirm(false); setConfirmationData(null); }}
          onClose={() => { setShowConfirm(false); setConfirmationData(null); }}
        />
      )}
    </div>
  );
}
