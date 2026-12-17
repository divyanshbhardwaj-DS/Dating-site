import { useContext } from 'react';
import { CallContext, type CallContextType } from './CallContext';

export function useCall(): CallContextType {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return context;
}
