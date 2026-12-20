import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './useAuth';
import LoadingScreen from '../components/LoadingScreen';

export default function GuestRoute({ children }: { children: React.ReactNode }) {
  const { status, loading, profileLoading } = useAuth();
  const location = useLocation();

  if (loading || profileLoading || status === 'loading') {
    return <LoadingScreen message="Checking session..." />;
  }

  if (status === 'authenticated') {
    const fromLocation = (location.state as any)?.from;
    const targetPath = fromLocation?.pathname;
    const targetSearch = fromLocation?.search || '';
    const destination =
      targetPath && targetPath !== '/login' && targetPath !== '/signup' && targetPath !== '/onboarding'
        ? `${targetPath}${targetSearch}`
        : '/home';
    return <Navigate to={destination} replace />;
  }

  if (status === 'needs-profile') {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}
