import { createContext, useContext, useEffect, useState } from 'react';
import { authApi } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('splitwise_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('splitwise_token');
    if (!token) {
      setLoading(false);
      return;
    }
    authApi
      .me()
      .then((me) => {
        setUser(me);
        localStorage.setItem('splitwise_user', JSON.stringify(me));
      })
      .catch(() => {
        localStorage.removeItem('splitwise_token');
        localStorage.removeItem('splitwise_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const saveSession = (authResponse) => {
    localStorage.setItem('splitwise_token', authResponse.token);
    localStorage.setItem('splitwise_user', JSON.stringify(authResponse.user));
    setUser(authResponse.user);
  };

  const login = async (email, password) => {
    const res = await authApi.login({ email, password });
    saveSession(res);
    return res.user;
  };

  const register = async (name, email, password, upiId) => {
    const res = await authApi.register({ name, email, password, upiId });
    saveSession(res);
    return res.user;
  };

  const logout = () => {
    localStorage.removeItem('splitwise_token');
    localStorage.removeItem('splitwise_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);