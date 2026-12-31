import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ChatProvider } from './context/ChatContext';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import ChooseUsername from './pages/ChooseUsername';
import Groups from './pages/Groups';
import GroupDetail from './pages/GroupDetail';
import JoinGroup from './pages/JoinGroup';
import People from './pages/People';
import PersonDetail from './pages/PersonDetail';
import RecentActivity from './pages/RecentActivity';
import Settings from './pages/Settings';
import Privacy from './pages/Privacy';
import TermsAndCondition from './pages/TermsAndCondition';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { closeTopDialog } from './utils/backButton';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, userProfile, loading, profileFailed, retryProfile, logout } = useAuth();
  const location = useLocation();

  if (loading) return <div className="flex h-screen items-center justify-center">Loading...</div>;
  if (!currentUser) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (profileFailed || !userProfile) {
    return (
      <main className="flex h-screen flex-col items-center justify-center gap-3 px-8 text-center">
        <h1 className="text-xl font-bold text-[#1a2d2a]">We couldn't load your account</h1>
        <p className="max-w-sm text-sm text-[#6e8581]">You're signed in, but your profile didn't load. Check your connection and try again.</p>
        <button onClick={retryProfile} className="mt-2 rounded-xl gradient-brand px-6 py-3 text-sm font-semibold text-white active-bounce">Try again</button>
        <button onClick={logout} className="py-2 text-sm font-medium text-slate-500 hover:text-slate-700">Sign out</button>
      </main>
    );
  }
  if (!userProfile.username) return <ChooseUsername />;

  return <>{children}</>;
}

/** Android's back button: close the open dialog, then go back, then leave from the first screen. */
function AndroidBackButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = NativeApp.addListener('backButton', ({ canGoBack }) => {
      if (closeTopDialog()) return;
      if (pathname === '/dashboard' || pathname === '/login') NativeApp.minimizeApp();
      else if (canGoBack) navigate(-1);
      else navigate('/dashboard', { replace: true });
    });
    return () => { listener.then(l => l.remove()); };
  }, [pathname, navigate]);

  return null;
}

export default function App() {
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      // Add class immediately so CSS padding applies on first render
      document.body.classList.add('native-platform');
      
      StatusBar.setStyle({ style: Style.Dark }).catch(console.error);
    }
  }, []);

  return (
    <AuthProvider>
      <DataProvider>
        <ChatProvider>
        <Router>
          <AndroidBackButton />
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
              <Route path="/join/:code" element={<JoinGroup />} />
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
