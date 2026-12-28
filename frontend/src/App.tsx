import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { DashboardLayout } from "./layouts/DashboardLayout";
import LoginPage from "./pages/LoginPage";
import ProfessorDashboardPage from "./pages/professor/ProfessorDashboard";
import ExamListPage from "./pages/professor/ExamListPage";
import ExamDetailPage from "./pages/professor/ExamDetailPage";
import EvaluationWorkspacePage from "./pages/professor/EvaluationWorkspacePage";
import SubjectsPage from "./pages/professor/SubjectsPage";
import SubjectDetailPage from "./pages/professor/SubjectDetailPage";
import ReevaluationsPage from "./pages/professor/ReevaluationsPage";
import StudentDashboardPage from "./pages/student/StudentDashboard";
import StudentResultsPage from "./pages/student/StudentResultsPage";
import StudentScriptViewerPage from "./pages/student/StudentScriptViewerPage";
import PracticePage from "./pages/student/PracticePage";
import ProgressPage from "./pages/student/ProgressPage";

function ProtectedRoute({
  role,
  children,
  fullBleed = false,
}: {
  role: "professor" | "student";
  children: React.ReactNode;
  fullBleed?: boolean;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) {
    return <Navigate to={user.role === "professor" ? "/professor" : "/student"} replace />;
  }
  return <DashboardLayout fullBleed={fullBleed}>{children}</DashboardLayout>;
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === "professor" ? "/professor" : "/student"} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Professor Routes */}
          <Route
            path="/professor"
            element={
              <ProtectedRoute role="professor">
                <ProfessorDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/professor/subjects"
            element={
              <ProtectedRoute role="professor">
                <SubjectsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/professor/subjects/:id"
            element={
              <ProtectedRoute role="professor">
                <SubjectDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/professor/reevaluations"
            element={
              <ProtectedRoute role="professor">
                <ReevaluationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/professor/exams"
            element={
              <ProtectedRoute role="professor">
                <ExamListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/professor/exams/:id"
            element={
              <ProtectedRoute role="professor">
                <ExamDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/professor/scripts/:id"
            element={
              <ProtectedRoute role="professor" fullBleed>
                <EvaluationWorkspacePage />
              </ProtectedRoute>
            }
          />

          {/* Student Routes */}
          <Route
            path="/student"
            element={
              <ProtectedRoute role="student">
                <StudentDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/results"
            element={
              <ProtectedRoute role="student">
                <StudentResultsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/scripts/:id"
            element={
              <ProtectedRoute role="student" fullBleed>
                <StudentScriptViewerPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/practice/:scriptId"
            element={
              <ProtectedRoute role="student">
                <PracticePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/progress"
            element={
              <ProtectedRoute role="student">
                <ProgressPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<RootRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
