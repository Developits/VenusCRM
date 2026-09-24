/**
 * src/App.jsx
 * Root router — BrowserRouter with all pages.
 */
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import StudentTimeline from './pages/StudentTimeline.jsx';
import TaskList from './pages/TaskList.jsx';
import Students from './pages/Students.jsx';
import Templates from './pages/Templates.jsx';
import Layout from './components/Layout.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/students/:id" element={<StudentTimeline />} />
          <Route path="/tasklist" element={<TaskList />} />
          <Route path="/students" element={<Students />} />
          <Route path="/templates" element={<Templates />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
