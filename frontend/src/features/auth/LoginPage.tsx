import { useEffect, useState, useRef } from 'react';
import axios from 'axios';

const SHOW_DEV_LOGIN = import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEV_LOGIN === '1';
import { Printer, ShieldAlert, Loader2, KeyRound, Mail, LogIn, UserPlus, User } from 'lucide-react';

interface LoginPageProps {
  onLoginSuccess: (token: string, user: any) => void;
}

export default function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [activeTab, setActiveTab] = useState<'LOGIN' | 'REGISTER' | 'GOOGLE'>('LOGIN');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [workshopName, setWorkshopName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<'SELLER' | 'PRINTER'>('SELLER');

  const roleRef = useRef(role);
  const workshopNameRef = useRef(workshopName);
  useEffect(() => {
    roleRef.current = role;
    workshopNameRef.current = workshopName;
  }, [role, workshopName]);

  const handleCredentialResponse = async (response: any) => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.post('/api/auth/google', { 
        id_token: response.credential,
        role: roleRef.current,
        workshop_name: roleRef.current === 'PRINTER' ? workshopNameRef.current : undefined
      });
      onLoginSuccess(res.data.token, res.data.user);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Đăng nhập Google thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (roleToLogin: 'SELLER' | 'PRINTER') => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.post('/api/auth/dev-login', { role: roleToLogin });
      onLoginSuccess(res.data.token, res.data.user);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Đăng nhập nhanh thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await axios.post('/api/auth/login', { email, password });
      onLoginSuccess(res.data.token, res.data.user);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Mật khẩu phải có ít nhất 8 ký tự, gồm cả chữ và số.');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await axios.post('/api/auth/register', { 
        name, 
        email, 
        password, 
        role,
        workshop_name: role === 'PRINTER' ? workshopName : undefined,
        phone
      });
      onLoginSuccess(res.data.token, res.data.user);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Đăng ký thất bại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      if ((window as any).google && activeTab === 'GOOGLE') {
        const client_id = import.meta.env.VITE_GOOGLE_CLIENT_ID;
        if (client_id && document.getElementById('google-signin-btn')) {
          (window as any).google.accounts.id.initialize({ client_id, callback: handleCredentialResponse, auto_select: false });
          (window as any).google.accounts.id.renderButton(
            document.getElementById('google-signin-btn'),
            { theme: 'outline', size: 'large', width: 340, text: 'signin_with', shape: 'pill' }
          );
        }
        clearInterval(interval);
      } else if (attempts > 30) {
        clearInterval(interval);
      }
    }, 200);
    return () => clearInterval(interval);
  }, [activeTab]);

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-100 p-4 font-sans relative overflow-hidden text-slate-800">
      {/* Ambient glows */}
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-violet-300/30 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-fuchsia-300/25 rounded-full blur-[120px] pointer-events-none" />

      <div className="w-full max-w-md bg-white/95 border border-slate-200/80 rounded-3xl p-8 shadow-2xl backdrop-blur-xl relative z-10 space-y-6">
        {/* Header title */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-violet-600 to-fuchsia-600 shadow-lg shadow-violet-500/20 mb-2">
            <Printer className="w-7 h-7 text-white" />
          </div>
          <span className="block text-[11px] font-black uppercase tracking-widest text-violet-600">
            Printing Shop Portal
          </span>
          <h1 className="text-2xl font-black text-slate-900">Xác Thực Tài Khoản</h1>
          <p className="text-xs text-slate-500">Quản lý hệ thống xưởng in ấn chuyên nghiệp</p>
        </div>

        {/* Error notification */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-3.5 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 flex-shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Success notification */}
        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl p-3.5 text-xs flex items-center gap-2">
            <span>{successMsg}</span>
          </div>
        )}

        {/* Tabs: Đăng nhập | Đăng ký | Google */}
        <div className="grid grid-cols-3 gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1 text-xs font-bold">
          <button
            onClick={() => { setActiveTab('LOGIN'); setError(null); }}
            className={`py-2 rounded-lg transition-all ${
              activeTab === 'LOGIN' ? 'bg-violet-600 text-white shadow-md' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đăng nhập
          </button>
          <button
            onClick={() => { setActiveTab('REGISTER'); setError(null); }}
            className={`py-2 rounded-lg transition-all ${
              activeTab === 'REGISTER' ? 'bg-violet-600 text-white shadow-md' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đăng ký
          </button>
          <button
            onClick={() => { setActiveTab('GOOGLE'); setError(null); }}
            className={`py-2 rounded-lg transition-all ${
              activeTab === 'GOOGLE' ? 'bg-violet-600 text-white shadow-md' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Google
          </button>
        </div>

        {/* TAB 1: ĐĂNG NHẬP */}
        {activeTab === 'LOGIN' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4 pt-1 text-xs">
            <div>
              <label className="text-slate-700 font-bold mb-1 block">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="Nhập địa chỉ email..."
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-slate-700 font-bold mb-1 block">Mật khẩu</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="Nhập mật khẩu..."
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 font-bold text-white transition-all flex items-center justify-center gap-2 shadow-lg shadow-violet-600/25 cursor-pointer disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              Đăng Nhập
            </button>
          </form>
        )}

        {/* TAB 2: ĐĂNG KÝ */}
        {activeTab === 'REGISTER' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-4 pt-1 text-xs">
            <div>
              <label className="text-slate-700 font-bold mb-1 block">Họ và tên</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="Nhập họ và tên..."
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-slate-700 font-bold mb-1 block">Email đăng ký</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="name@example.com"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-slate-700 font-bold mb-1 block">Mật khẩu</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="Ít nhất 8 ký tự, gồm chữ và số"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-slate-700 font-bold mb-1 block">Nhập lại mật khẩu</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="Xác nhận lại mật khẩu..."
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-slate-700 font-bold mb-1.5 block">Tôi muốn tham gia với vai trò</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('SELLER')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                    role === 'SELLER'
                      ? 'border-violet-600 bg-violet-50 text-violet-900 font-bold ring-2 ring-violet-500/20'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-sm font-bold flex items-center gap-1.5 mb-0.5">
                    🏪 Người Bán (Seller)
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug">
                    Kết nối xưởng, lấy phôi và gửi đơn in POD sang xưởng
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('PRINTER')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                    role === 'PRINTER'
                      ? 'border-violet-600 bg-violet-50 text-violet-900 font-bold ring-2 ring-violet-500/20'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-sm font-bold flex items-center gap-1.5 mb-0.5">
                    🖨️ Xưởng In (Printer)
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug">
                    Đăng phôi, phê duyệt hợp tác Seller và nhận đơn in
                  </div>
                </button>
              </div>
            </div>

            {role === 'PRINTER' && (
              <div>
                <label className="text-slate-700 font-bold mb-1 block">Tên xưởng in / Workshop</label>
                <input
                  type="text"
                  value={workshopName}
                  onChange={e => setWorkshopName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="VD: Xưởng In Nam Định POD..."
                  required={role === 'PRINTER'}
                />
              </div>
            )}

            <div>
              <label className="text-slate-700 font-bold mb-1 block">Số điện thoại liên hệ</label>
              <input
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                placeholder="0901234567"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 font-bold text-white transition-all flex items-center justify-center gap-2 shadow-lg shadow-violet-600/25 cursor-pointer disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              Đăng Ký Tài Khoản
            </button>
          </form>
        )}

        {/* TAB 3: ĐĂNG NHẬP BẰNG GOOGLE */}
        {activeTab === 'GOOGLE' && (
          <div className="py-2 space-y-4 text-xs">
            <div>
              <label className="text-slate-700 font-bold mb-1.5 block">
                Chọn vai trò của bạn trước khi tiếp tục
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('SELLER')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                    role === 'SELLER'
                      ? 'border-violet-600 bg-violet-50 text-violet-900 font-bold ring-2 ring-violet-500/20'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center gap-1.5 mb-0.5">
                    🏪 Người Bán (Seller)
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">
                    Kết nối xưởng & đặt in đơn POD
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('PRINTER')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                    role === 'PRINTER'
                      ? 'border-violet-600 bg-violet-50 text-violet-900 font-bold ring-2 ring-violet-500/20'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center gap-1.5 mb-0.5">
                    🖨️ Xưởng In (Printer)
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">
                    Đăng phôi & nhận sản xuất đơn
                  </div>
                </button>
              </div>
            </div>

            {role === 'PRINTER' && (
              <div>
                <label className="text-slate-700 font-bold mb-1 block">
                  Tên xưởng in / Workshop (tùy chọn)
                </label>
                <input
                  type="text"
                  value={workshopName}
                  onChange={e => setWorkshopName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-violet-600 font-medium"
                  placeholder="VD: Xưởng In Hà Nội Direct..."
                />
              </div>
            )}

            <p className="text-[11px] text-slate-400 text-center leading-tight">
              (Nếu tài khoản lần đầu đăng nhập, hệ thống sẽ tự động gán vai trò này)
            </p>

            <div className="pt-2 text-center">
              {loading ? (
                <div className="h-[44px] bg-violet-50 border border-violet-200 rounded-full flex items-center justify-center gap-2 text-xs text-violet-700 font-bold">
                  <Loader2 className="w-4 h-4 animate-spin" /> Đang xác thực với Google...
                </div>
              ) : (
                <div className="flex justify-center">
                  <div id="google-signin-btn" />
                </div>
              )}
            </div>
          </div>
        )}

        {/* QUICK TEST LOGIN SHORTCUTS: chỉ hiện khi build dev với VITE_ENABLE_DEV_LOGIN=1 (backend cũng phải bật ENABLE_DEV_LOGIN) */}
        {SHOW_DEV_LOGIN && (
        <div className="pt-2 border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 block mb-2 text-center">
            ⚡ Đăng nhập nhanh tài khoản thử nghiệm:
          </span>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => handleQuickLogin('SELLER')}
              disabled={loading}
              className="px-2.5 py-2 rounded-lg bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200 hover:bg-emerald-100 transition-colors flex items-center justify-center gap-1 cursor-pointer"
            >
              🏪 Seller Demo
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('PRINTER')}
              disabled={loading}
              className="px-2.5 py-2 rounded-lg bg-violet-50 text-violet-800 font-semibold border border-violet-200 hover:bg-violet-100 transition-colors flex items-center justify-center gap-1 cursor-pointer"
            >
              🖨️ Xưởng In Demo
            </button>
          </div>
        </div>
        )}

        <div className="pt-2 text-center border-t border-slate-100">
          <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">
            Printing Shop Ecosystem &copy; 2026
          </span>
        </div>
      </div>
    </div>
  );
}
