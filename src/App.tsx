import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ChatProvider } from './context/ChatContext';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Groups from './pages/Groups';
import GroupDetail from './pages/GroupDetail';
import People from './pages/People';
import PersonDetail from './pages/PersonDetail';
import RecentActivity from './pages/RecentActivity';
import Settings from './pages/Settings';
import Privacy from './pages/Privacy';
import TermsAndCondition from './pages/TermsAndCondition';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Capacitor } from '@capacitor/core';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, loading } = useAuth();

  if (loading) return <div className="flex h-screen items-center justify-center">Loading...</div>;
  if (!currentUser) return <Navigate to="/login" />;

  return <>{children}</>;
}

export default function App() {
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      // Add class immediately so CSS padding applies on first render
      document.body.classList.add('native-platform');
      
      StatusBar.setBackgroundColor({ color: '#044d4b' }).catch(console.error);
      StatusBar.setStyle({ style: Style.Dark }).catch(console.error);
      StatusBar.setOverlaysWebView({ overlay: false }).catch(console.error);
    }
  }, []);

  return (
    <AuthProvider>
      <DataProvider>
        <ChatProvider>
        <Router>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/termsandcondition" element={<TermsAndCondition />} />
            <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/recent" element={<RecentActivity />} />
              <Route path="/groups" element={<Groups />} />
              <Route path="/analytics" element={<RecentActivity />} />
              <Route path="/groups/:groupId" element={<GroupDetail />} />
              <Route path="/people" element={<People />} />
              <Route path="/people/:uid" element={<PersonDetail />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Router>
        </ChatProvider>
      </DataProvider>
    </AuthProvider>
  );
}
