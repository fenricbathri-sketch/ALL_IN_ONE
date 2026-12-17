/** A new academy starts with the setup wizard: Today sends a Super Admin there until it was finished, skipped or put off for this visit. */
import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { isSetUp } from '../../../shared/basics';

let later = false;
export const setUpLater = (): void => void (later = true);

export const SetupFirst: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isSuperAdmin } = useAuth();
  return isSuperAdmin && !isSetUp() && !later ? <Navigate to="/setup" replace /> : <>{children}</>;
};
