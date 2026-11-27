import React, { useEffect, useRef, useState } from "react";
import { apiRequest } from "./api";

interface User {
  id: number;
  name: string;
  email: string;
  role: "customer" | "agent" | "admin";
}

interface Order {
  id: string;
  status: string;
  delivery_date: string | null;
  total_amount: number;
  item_name: string;
  category: string;
}

interface Ticket {
  id: number;
  customer_id: number;
  order_id: string | null;
  subject: string;
  description: string;
  category: string;
  status: string;
  priority: string;
  created_at: string;
}

interface Message {
  id: number;
  ticket_id: number;
  sender_type: string;
  content: string;
  created_at: string;
}

interface Refund {
  id: number;
  order_id: string;
  ticket_id: number;
  amount: number;
  reason: string;
  status: string;
  created_at: string;
}

interface Escalation {
  id: number;
  ticket_id: number;
  summary: string;
  priority: string;
  decision: string;
  internal_note: string | null;
  created_at?: string;
}

function StatusBadge({ value }: { value: string }) {
  const normalized = (value || "").toLowerCase();
  const styles: Record<string, string> = {
    delivered: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    resolved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    open: "bg-sky-50 text-sky-700 ring-sky-600/20",
    shipped: "bg-sky-50 text-sky-700 ring-sky-600/20",
    pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
    pending_approval: "bg-amber-50 text-amber-700 ring-amber-600/20",
    escalated: "bg-amber-50 text-amber-700 ring-amber-600/20",
    info_requested: "bg-amber-50 text-amber-700 ring-amber-600/20",
    high: "bg-rose-50 text-rose-700 ring-rose-600/20",
    rejected: "bg-rose-50 text-rose-700 ring-rose-600/20",
    cancelled: "bg-rose-50 text-rose-700 ring-rose-600/20",
    medium: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
    low: "bg-slate-100 text-slate-600 ring-slate-500/20",
    closed: "bg-slate-100 text-slate-600 ring-slate-500/20",
  };
  const cls = styles[normalized] || "bg-slate-100 text-slate-700 ring-slate-500/20";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${cls}`}>
      {value.replace("_", " ")}
    </span>
  );
}

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("token"));
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("alice@example.com");
  const [password, setPassword] = useState("Customer@123");

  const [orders, setOrders] = useState<Order[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [escalations, setEscalations] = useState<Escalation[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [ticketOrder, setTicketOrder] = useState<Order | null>(null);
  const [ticketRefunds, setTicketRefunds] = useState<Refund[]>([]);

  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Electronics");
  const [orderId, setOrderId] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [activeTab, setActiveTab] = useState<"tickets" | "escalations">("tickets");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const isStaff = user?.role === "agent" || user?.role === "admin";

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function loadDashboard(authToken: string, currentUser: User) {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);
      if (priorityFilter) qs.set("priority", priorityFilter);

      const [orderData, ticketData, refundData] = await Promise.all([
        apiRequest("/api/orders", {}, authToken),
        apiRequest(`/api/tickets${qs.toString() ? `?${qs.toString()}` : ""}`, {}, authToken),
        apiRequest("/api/refunds", {}, authToken),
      ]);
      setOrders(orderData);
      setTickets(ticketData);
      setRefunds(refundData);

      if (currentUser.role === "agent" || currentUser.role === "admin") {
        const escData = await apiRequest("/api/escalations", {}, authToken);
        setEscalations(escData);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function openTicket(id: number, authToken = token) {
    if (!authToken) return;
    setError(null);
    try {
      const detail = await apiRequest(`/api/tickets/${id}`, {}, authToken);
      setSelectedTicketId(id);
      setMessages(detail.messages || []);
      setTicketOrder(detail.order || null);
      setTicketRefunds(detail.refunds || []);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (!token) return;
    apiRequest("/api/auth/me", {}, token)
      .then((u: User) => {
        setUser(u);
        loadDashboard(token, u);
      })
      .catch(() => {
        localStorage.removeItem("token");
        setToken(null);
        setUser(null);
      });
  }, [token]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (authMode === "register" && name.trim().length < 2) {
      setError("Please enter your full name (minimum 2 characters).");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setLoading(true);
    try {
      const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = authMode === "login" ? { email, password } : { name, email, password };
      const data = await apiRequest(endpoint, { method: "POST", body: JSON.stringify(payload) });
      localStorage.setItem("token", data.access_token);
      setToken(data.access_token);
      setUser(data.user);
      await loadDashboard(data.access_token, data.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem("token");
    setToken(null);
    setUser(null);
    setSelectedTicketId(null);
    setMessages([]);
    setError(null);
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !user) return;
    if (subject.trim().length < 3 || description.trim().length < 5) {
      setError("Please provide a valid subject (3+ chars) and description (5+ chars).");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const created = await apiRequest(
        "/api/tickets",
        {
          method: "POST",
          body: JSON.stringify({
            subject: subject.trim(),
            description: description.trim(),
            category,
            order_id: orderId || null,
          }),
        },
        token
      );
      setSubject("");
      setDescription("");
      setOrderId("");
      await loadDashboard(token, user);
      await openTicket(created.id, token);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !user || !selectedTicketId || !chatInput.trim() || sendingMsg) return;
    setError(null);
    setSendingMsg(true);
    try {
      await apiRequest(
        `/api/tickets/${selectedTicketId}/messages`,
        { method: "POST", body: JSON.stringify({ content: chatInput.trim() }) },
        token
      );
      setChatInput("");
      await openTicket(selectedTicketId, token);
      await loadDashboard(token, user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSendingMsg(false);
    }
  }

  async function handleEscalationDecision(escId: number, decision: "approved" | "rejected" | "info_requested") {
    if (!token || !user) return;
    setError(null);
    try {
      await apiRequest(
        `/api/escalations/${escId}/review`,
        { method: "POST", body: JSON.stringify({ decision, internal_note: reviewNotes[escId] || "" }) },
        token
      );
      setReviewNotes((prev) => ({ ...prev, [escId]: "" }));
      await loadDashboard(token, user);
      if (selectedTicketId) await openTicket(selectedTicketId, token);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleTicketStatusChange(id: number, nextStatus: string) {
    if (!token || !user) return;
    try {
      await apiRequest(`/api/tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) }, token);
      await loadDashboard(token, user);
      if (selectedTicketId === id) await openTicket(id, token);
    } catch (err: any) {
      setError(err.message);
    }
  }

  function fillDemoAccount(demoEmail: string, demoPass: string) {
    setAuthMode("login");
    setEmail(demoEmail);
    setPassword(demoPass);
    setError(null);
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-sage-50 via-slate-50 to-emerald-50/40 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-sage-600 text-white flex items-center justify-center font-bold text-xl shadow-md">
            DS
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            DevSecOps Support & Refund Portal
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {authMode === "login"
              ? "Sign in to manage orders, AI support tickets, and refunds"
              : "Create a customer account to get started"}
          </p>
        </div>

        <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-white/90 backdrop-blur py-8 px-6 shadow-xl shadow-slate-200/60 ring-1 ring-slate-200/80 rounded-2xl sm:px-10">
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => { setAuthMode("login"); setError(null); }}
                className={`py-2 text-sm font-medium rounded-lg transition ${
                  authMode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode("register"); setError(null); }}
                className={`py-2 text-sm font-medium rounded-lg transition ${
                  authMode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleAuth} className="space-y-4">
              {authMode === "register" && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    placeholder="Chirag Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-sage-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sage-700 focus:outline-none focus:ring-2 focus:ring-sage-500 focus:ring-offset-2 disabled:opacity-50 transition"
              >
                {loading ? "Authenticating..." : authMode === "login" ? "Sign In" : "Create Account"}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500 mb-2.5 text-center">Quick Demo Credentials</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemoAccount("alice@example.com", "Customer@123")}
                  className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-sage-50 hover:border-sage-200 px-3 py-2 text-left transition"
                >
                  <div className="text-xs font-semibold text-slate-800">Customer (Alice)</div>
                  <div className="text-[11px] text-slate-500 truncate">alice@example.com</div>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount("agent@example.com", "Agent@123")}
                  className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-sage-50 hover:border-sage-200 px-3 py-2 text-left transition"
                >
                  <div className="text-xs font-semibold text-slate-800">Support Staff</div>
                  <div className="text-[11px] text-slate-500 truncate">agent@example.com</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) || null;
  const openTicketCount = tickets.filter((t) => t.status === "open" || t.status === "escalated").length;
  const pendingEscalationCount = escalations.filter((e) => e.decision === "pending").length;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-sage-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              DS
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                DevSecOps Commerce Support
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block">
                {isStaff ? "Internal Operations & Escalation Console" : "Customer Orders, AI Support & Refund Center"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-semibold text-slate-800">{user.name}</div>
              <div className="text-xs text-slate-500">{user.email}</div>
            </div>
            <span className="inline-flex items-center rounded-full bg-sage-100 px-2.5 py-1 text-xs font-semibold text-sage-700 uppercase tracking-wide">
              {user.role}
            </span>
            <button
              onClick={handleLogout}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-center justify-between text-sm text-rose-800">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="text-rose-600 font-semibold hover:underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Overview Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
            <div className="text-xs font-medium text-slate-500">{isStaff ? "Total Orders" : "Your Orders"}</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{orders.length}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Active Tickets</div>
            <div className="mt-1 text-2xl font-bold text-sky-600">{openTicketCount}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Refund Requests</div>
            <div className="mt-1 text-2xl font-bold text-emerald-600">{refunds.length}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
            <div className="text-xs font-medium text-slate-500">
              {isStaff ? "Pending Escalations" : "Total Tickets"}
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-600">
              {isStaff ? pendingEscalationCount : tickets.length}
            </div>
          </div>
        </div>

        {/* Main Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (5 cols): Customer Orders/Create Ticket OR Staff Queue/Escalations */}
          <div className="lg:col-span-5 space-y-6">
            {!isStaff ? (
              <>
                {/* Create Support Ticket Card */}
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-bold text-slate-900">New Support Ticket / AI Chat</h2>
                    <span className="text-xs font-medium text-sage-700 bg-sage-50 px-2.5 py-0.5 rounded-full">
                      AI Assisted
                    </span>
                  </div>
                  <form onSubmit={handleCreateTicket} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Subject</label>
                      <input
                        placeholder="e.g., Refund request for defective earbuds"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        required
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                        >
                          <option value="Electronics">Electronics</option>
                          <option value="Fashion">Fashion</option>
                          <option value="Home">Home</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Related Order (Optional)</label>
                        <select
                          value={orderId}
                          onChange={(e) => setOrderId(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                        >
                          <option value="">None / Ask later</option>
                          {orders.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.id} — {o.item_name} (₹{o.total_amount})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Description</label>
                      <textarea
                        placeholder="Describe your issue or ask for a refund..."
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={3}
                        required
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-xl bg-sage-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sage-700 disabled:opacity-50 transition"
                    >
                      {loading ? "Submitting..." : "Submit Ticket & Start AI Chat"}
                    </button>
                  </form>
                </section>

                {/* Recent Orders Card */}
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                  <h2 className="text-base font-bold text-slate-900 mb-3">Recent Orders</h2>
                  {orders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                      No orders associated with this account yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {orders.map((o) => (
                        <div key={o.id} className="rounded-xl border border-slate-200/80 p-3.5 hover:border-sage-300 transition">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-sage-700 bg-sage-50 px-2 py-0.5 rounded-md">
                              {o.id}
                            </span>
                            <StatusBadge value={o.status} />
                          </div>
                          <div className="mt-1.5 flex items-baseline justify-between gap-2">
                            <div className="text-sm font-semibold text-slate-900">{o.item_name}</div>
                            <div className="text-sm font-bold text-slate-900">₹{o.total_amount.toLocaleString()}</div>
                          </div>
                          <div className="mt-1 text-xs text-slate-500 flex justify-between">
                            <span>{o.category}</span>
                            <span>
                              {o.delivery_date
                                ? `Delivered ${new Date(o.delivery_date).toLocaleDateString()}`
                                : "Delivery pending"}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Refund Progress Card */}
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                  <h2 className="text-base font-bold text-slate-900 mb-3">Refund Tracker</h2>
                  {refunds.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                      No refund requests submitted yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {refunds.map((r) => (
                        <div key={r.id} className="rounded-xl border border-slate-200/80 p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-slate-900">
                              Refund #{r.id} · {r.order_id}
                            </span>
                            <StatusBadge value={r.status} />
                          </div>
                          <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
                            <span>Amount: <strong className="text-slate-900">₹{r.amount.toLocaleString()}</strong></span>
                            <span>Ticket #{r.ticket_id}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : (
              /* Staff Left Panel: Tickets Queue & Escalation Review Tabs */
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setActiveTab("tickets")}
                    className={`py-2 text-xs font-semibold rounded-lg transition ${
                      activeTab === "tickets" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                    }`}
                  >
                    Tickets Queue ({tickets.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("escalations")}
                    className={`py-2 text-xs font-semibold rounded-lg transition ${
                      activeTab === "escalations" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                    }`}
                  >
                    Escalations ({pendingEscalationCount} pending)
                  </button>
                </div>

                {activeTab === "tickets" ? (
                  <>
                    <div className="space-y-2">
                      <input
                        placeholder="Search by subject..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sage-500 focus:outline-none"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          value={statusFilter}
                          onChange={(e) => setStatusFilter(e.target.value)}
                          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="">All Status</option>
                          <option value="open">Open</option>
                          <option value="escalated">Escalated</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                        <select
                          value={priorityFilter}
                          onChange={(e) => setPriorityFilter(e.target.value)}
                          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="">All Priority</option>
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => loadDashboard(token!, user)}
                          className="rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition"
                        >
                          Filter
                        </button>
                      </div>
                    </div>

                    {tickets.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                        No tickets match your filters.
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                        {tickets.map((t) => (
                          <div
                            key={t.id}
                            onClick={() => openTicket(t.id)}
                            className={`rounded-xl border p-3.5 cursor-pointer transition ${
                              selectedTicketId === t.id
                                ? "border-sage-500 bg-sage-50/50 ring-1 ring-sage-500/30"
                                : "border-slate-200 hover:border-slate-300 bg-white"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-sm font-semibold text-slate-900">
                                #{t.id} · {t.subject}
                              </div>
                              <StatusBadge value={t.priority} />
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <StatusBadge value={t.status} />
                                {t.order_id && (
                                  <span className="text-xs font-medium text-slate-500">{t.order_id}</span>
                                )}
                              </div>
                              <select
                                value={t.status}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => handleTicketStatusChange(t.id, e.target.value)}
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                              >
                                <option value="open">open</option>
                                <option value="escalated">escalated</option>
                                <option value="resolved">resolved</option>
                                <option value="closed">closed</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-3 max-h-[580px] overflow-y-auto pr-1">
                    {escalations.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                        No escalated cases at the moment.
                      </div>
                    ) : (
                      escalations.map((esc) => (
                        <div key={esc.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/40">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => openTicket(esc.ticket_id)}
                              className="text-sm font-bold text-sage-700 hover:underline"
                            >
                              Escalation #{esc.id} · Ticket #{esc.ticket_id}
                            </button>
                            <StatusBadge value={esc.decision} />
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">{esc.summary}</p>
                          {esc.internal_note && (
                            <div className="text-xs bg-white border border-slate-200 rounded-lg p-2 text-slate-600">
                              <strong>Note:</strong> {esc.internal_note}
                            </div>
                          )}
                          <input
                            placeholder="Add internal review note..."
                            value={reviewNotes[esc.id] || ""}
                            onChange={(e) => setReviewNotes((prev) => ({ ...prev, [esc.id]: e.target.value }))}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-sage-500 focus:outline-none"
                          />
                          <div className="grid grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={() => handleEscalationDecision(esc.id, "approved")}
                              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 text-xs font-semibold transition"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEscalationDecision(esc.id, "rejected")}
                              className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white py-1.5 text-xs font-semibold transition"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEscalationDecision(esc.id, "info_requested")}
                              className="rounded-lg bg-amber-500 hover:bg-amber-600 text-white py-1.5 text-xs font-semibold transition"
                            >
                              Request Info
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right Column (7 cols): Customer Ticket List + Live AI Support Conversation */}
          <div className="lg:col-span-7 space-y-6">
            {!isStaff && (
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                <h2 className="text-base font-bold text-slate-900 mb-3">Your Support Tickets</h2>
                {tickets.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                    No support tickets yet. Use the form on the left to start a conversation with our AI Support Agent.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {tickets.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => openTicket(t.id)}
                        className={`rounded-xl border p-3.5 cursor-pointer transition ${
                          selectedTicketId === t.id
                            ? "border-sage-500 bg-sage-50/60 ring-1 ring-sage-500/30"
                            : "border-slate-200 hover:border-sage-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-500">Ticket #{t.id}</span>
                          <StatusBadge value={t.status} />
                        </div>
                        <div className="mt-1 text-sm font-semibold text-slate-900 truncate">{t.subject}</div>
                        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                          <span>{t.category}</span>
                          <span>{t.order_id || "No order linked"}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Conversation & Order Context Workspace */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
              {!selectedTicketId ? (
                <div className="p-12 text-center">
                  <div className="mx-auto h-12 w-12 rounded-2xl bg-sage-50 text-sage-600 flex items-center justify-center font-bold text-lg">
                    AI
                  </div>
                  <h3 className="mt-3 text-base font-bold text-slate-900">Select a Ticket to View Conversation</h3>
                  <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                    Click any ticket to inspect order details, track refund eligibility, and chat with the AI support agent.
                  </p>
                </div>
              ) : (
                <>
                  {/* Ticket Detail Header */}
                  <div className="p-5 border-b border-slate-200/80 bg-slate-50/70 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">
                            Ticket #{selectedTicketId} {selectedTicket ? `— ${selectedTicket.subject}` : ""}
                          </h3>
                          {selectedTicket && <StatusBadge value={selectedTicket.status} />}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Category: {selectedTicket?.category} · Priority: {selectedTicket?.priority}
                        </p>
                      </div>
                    </div>

                    {(ticketOrder || ticketRefunds.length > 0) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        {ticketOrder && (
                          <div className="rounded-xl bg-white border border-slate-200/80 p-3 text-xs">
                            <div className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
                              Linked Order
                            </div>
                            <div className="mt-1 font-bold text-slate-900">
                              {ticketOrder.id} · {ticketOrder.item_name}
                            </div>
                            <div className="mt-0.5 text-slate-600 flex items-center justify-between">
                              <span>₹{ticketOrder.total_amount.toLocaleString()}</span>
                              <StatusBadge value={ticketOrder.status} />
                            </div>
                          </div>
                        )}
                        {ticketRefunds.length > 0 && (
                          <div className="rounded-xl bg-white border border-slate-200/80 p-3 text-xs">
                            <div className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
                              Refund Status
                            </div>
                            {ticketRefunds.map((r) => (
                              <div key={r.id} className="mt-1 flex items-center justify-between">
                                <span className="font-bold text-slate-900">
                                  #{r.id} · ₹{r.amount.toLocaleString()}
                                </span>
                                <StatusBadge value={r.status} />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Chat Message Stream */}
                  <div className="p-5 space-y-4 max-h-[420px] overflow-y-auto bg-slate-50/30">
                    {messages.length === 0 ? (
                      <p className="text-center text-sm text-slate-400 py-8">No messages in this thread yet.</p>
                    ) : (
                      messages.map((m) => {
                        const isMine =
                          (!isStaff && m.sender_type === "customer") ||
                          (isStaff && m.sender_type === "support_staff");
                        const isSystem = m.sender_type === "system";
                        const labelMap: Record<string, string> = {
                          customer: "Customer",
                          ai_agent: "AI Support Agent",
                          support_staff: "Support Specialist",
                          system: "System Notice",
                        };

                        if (isSystem) {
                          return (
                            <div key={m.id} className="flex justify-center">
                              <div className="rounded-full bg-amber-50 border border-amber-200 px-4 py-1.5 text-xs font-medium text-amber-800">
                                {m.content}
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div key={m.id} className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                            <div className="flex items-center gap-2 mb-1 px-1">
                              <span className="text-[11px] font-semibold text-slate-600">
                                {labelMap[m.sender_type] || m.sender_type}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </span>
                            </div>
                            <div
                              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap shadow-sm ${
                                isMine
                                  ? "bg-sage-600 text-white rounded-br-sm"
                                  : m.sender_type === "ai_agent"
                                  ? "bg-white border border-sage-200 text-slate-800 rounded-bl-sm"
                                  : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                              }`}
                            >
                              {m.content}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={chatBottomRef} />
                  </div>

                  {/* Chat Composer */}
                  <form onSubmit={handleSendMessage} className="p-4 border-t border-slate-200/80 bg-white flex gap-2.5">
                    <input
                      placeholder={
                        isStaff
                          ? "Reply to customer or post an update..."
                          : "Ask about policy, share an Order ID (e.g., ORD-1001), or request a refund..."
                      }
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      disabled={sendingMsg}
                      className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
                    />
                    <button
                      type="submit"
                      disabled={sendingMsg || !chatInput.trim()}
                      className="rounded-xl bg-sage-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sage-700 disabled:opacity-50 transition"
                    >
                      {sendingMsg ? "Sending..." : "Send"}
                    </button>
                  </form>
                </>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}