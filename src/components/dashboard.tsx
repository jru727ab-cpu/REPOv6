"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { createSupabaseBrowserClient, supabaseConfigured } from "@/lib/supabase/browser";

const sports = [
  "Strategy",
  "Boxing",
  "Drag racing",
  "NASCAR",
  "Bowling",
  "Sniper bullseye",
  "Rock paper scissors",
] as const;

const initialAgents = [
  { name: "Wisdom", discipline: "Wisdom" },
  { name: "Knowledge", discipline: "Knowledge" },
  { name: "Understanding", discipline: "Understanding" },
  { name: "Logic", discipline: "Logic" },
  { name: "Reason", discipline: "Reason" },
  { name: "Ration", discipline: "The seven liberal arts & sciences" },
  { name: "Synthesis", discipline: "Center leader · esoteric & exoteric" },
];

type Agent = { name: string; discipline: string };
type Lobby = {
  id: string;
  host_id: string;
  sport: string;
  team_size: number;
  status: string;
  created_at: string;
  host: { handle: string } | { handle: string }[] | null;
};

function sportKey(sport: string) {
  return sport.toLowerCase().replaceAll(" ", "-");
}

function hostHandle(host: Lobby["host"]) {
  return Array.isArray(host) ? host[0]?.handle : host?.handle;
}

export function Dashboard() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [user, setUser] = useState<User | null>(null);
  const [lobbies, setLobbies] = useState<Lobby[]>([]);
  const [agents, setAgents] = useState<Agent[]>(initialAgents);
  const [formation, setFormation] = useState("Wisdom circle");
  const [filter, setFilter] = useState("All disciplines");
  const [showAuth, setShowAuth] = useState(false);
  const [showRoster, setShowRoster] = useState(false);
  const [showChallenge, setShowChallenge] = useState(false);
  const [signUp, setSignUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [matchSport, setMatchSport] = useState<string>("Strategy");
  const [teamSize, setTeamSize] = useState(1);

  const loadLobbies = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("matches")
      .select("id, host_id, sport, team_size, status, created_at, host:profiles!matches_host_id_fkey(handle)")
      .eq("visibility", "public")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) {
      setNotice(`Could not load match lobbies: ${error.message}`);
      return;
    }
    setLobbies((data ?? []) as Lobby[]);
  }, [supabase]);

  const loadRoster = useCallback(async () => {
    if (!supabase || !user) return;
    const { data, error } = await supabase
      .from("agent_rosters")
      .select("formation_name, agents")
      .eq("profile_id", user.id)
      .maybeSingle();
    if (error) {
      setNotice(`Could not load your private lineup: ${error.message}`);
      return;
    }
    if (data) {
      setFormation(data.formation_name);
      setAgents(data.agents as Agent[]);
    }
  }, [supabase, user]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setNotice(`Could not read your session: ${error.message}`);
      if (active) setUser(data.session?.user ?? null);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        setFormation("Wisdom circle");
        setAgents(initialAgents);
      }
    });
    // Initial data reads are external Supabase synchronization.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLobbies();
    const channel = supabase
      .channel("public-match-lobbies")
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, () => {
        void loadLobbies();
      })
      .subscribe();
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [supabase, loadLobbies]);

  useEffect(() => {
    // Load the private roster when the authenticated account changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRoster();
  }, [loadRoster]);

  const visibleLobbies =
    filter === "All disciplines"
      ? lobbies
      : lobbies.filter((lobby) => lobby.sport === sportKey(filter));
  const displayedAgents = user
    ? agents
    : initialAgents.map((_, index) => ({
        name: `Position ${String(index + 1).padStart(2, "0")}`,
        discipline: index === 6 ? "Center leader" : "Private lineup",
      }));

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setAuthMessage("");
    const response = signUp
      ? await supabase.auth.signUp({ email: authEmail, password: authPassword })
      : await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });
    setBusy(false);
    if (response.error) {
      setAuthMessage(response.error.message);
      return;
    }
    if (signUp && !response.data.session) {
      setAuthMessage("Check your email to confirm your account, then sign in.");
      return;
    }
    setShowAuth(false);
    setAuthPassword("");
    setNotice(signUp ? "Your ABC account is ready." : "Signed in.");
  }

  async function saveRoster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) {
      setNotice("Sign in to save your private lineup.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("agent_rosters").upsert(
      { profile_id: user.id, formation_name: formation.trim(), agents },
      { onConflict: "profile_id" },
    );
    setBusy(false);
    if (error) {
      setNotice(`Could not save your lineup: ${error.message}`);
      return;
    }
    setShowRoster(false);
    setNotice("Private lineup saved to your account.");
  }

  async function createChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) {
      setShowChallenge(false);
      setShowAuth(true);
      setAuthMessage("Sign in before publishing a challenge.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("matches").insert({
      host_id: user.id,
      sport: sportKey(matchSport),
      team_size: teamSize,
      visibility: "public",
      status: "open",
    });
    setBusy(false);
    if (error) {
      setNotice(`Challenge was not published: ${error.message}`);
      return;
    }
    setShowChallenge(false);
    setNotice("Challenge published. Other signed-in players can see it now.");
    await loadLobbies();
  }

  async function acceptChallenge(id: string) {
    if (!supabase || !user) {
      setShowAuth(true);
      setAuthMessage("Sign in to accept a challenge.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("accept_match", { target_match: id });
    setBusy(false);
    if (error) {
      setNotice(`Could not accept this challenge: ${error.message}`);
      return;
    }
    setNotice("Challenge accepted. The lobby is paired; match execution is not connected yet.");
    await loadLobbies();
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setNotice(`Could not sign out: ${error.message}`);
    else setNotice("Signed out.");
  }

  function updateAgent(index: number, field: keyof Agent, value: string) {
    setAgents((current) =>
      current.map((agent, currentIndex) =>
        currentIndex === index ? { ...agent, [field]: value } : agent,
      ),
    );
  }

  return (
    <main className="shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="ABC home">
          <span className="brand-mark">A</span>
          <span><b>ABC</b><small>AGENT BATTLE CHAMPIONSHIP</small></span>
        </Link>
        <p className="nav-label">COMPETE</p>
        <nav className="nav" aria-label="Main navigation">
          <a className="nav-item active" href="#arena"><span>◈</span>Arena</a>
          <a className="nav-item" href="#lobbies"><span>⌘</span>Open lobbies</a>
          <a className="nav-item" href="#format"><span>↗</span>Competition format</a>
        </nav>
        <p className="nav-label workshop-label">YOUR WORKSHOP</p>
        <button className="nav-item" onClick={() => user ? setShowRoster(true) : setShowAuth(true)}><span>✳</span>Private lineup</button>
        <div className="sidebar-spacer" />
        <div className="integrity-card">
          <div className="integrity-top"><i />Fair play, always</div>
          <p>Lineups are private. Roster and match changes are guarded by database policies.</p>
        </div>
        <div className="sidebar-footer">
          <span className="avatar">{user ? (user.email?.slice(0, 1).toUpperCase() ?? "P") : "A"}</span>
          <span className="account-label">{user ? user.email : "Player account"}</span>
          {user ? <button className="text-button" onClick={signOut}>Sign out</button> : null}
        </div>
      </aside>

      <section className="main-area" id="arena">
        <header className="topbar">
          <span className="crumb">CHAMPIONSHIP <i>/</i> <b>ARENA</b></span>
          <div className="top-actions">
            <span className={`service-state ${supabaseConfigured ? "ready" : "missing"}`}>
              <i />{supabaseConfigured ? "SUPABASE CONFIGURED" : "SETUP REQUIRED"}
            </span>
            {user ? (
              <button className="button small" onClick={signOut}>Sign out</button>
            ) : (
              <button className="button small" onClick={() => setShowAuth(true)} disabled={!supabaseConfigured}>
                Sign in
              </button>
            )}
          </div>
        </header>

        <div className="page">
          <section className="hero-row">
            <div>
              <div className="eyebrow">THE FUTURE PLAYS HERE</div>
              <h1>Welcome to the arena.</h1>
              <p className="intro">Bring your agents. Bring your strategy. Let them compete.</p>
            </div>
            <div className="hero-actions">
              <button className="button" onClick={() => user ? setShowRoster(true) : setShowAuth(true)} disabled={!supabaseConfigured}>
                ✳ &nbsp; Configure lineup
              </button>
              <button className="button primary" onClick={() => user ? setShowChallenge(true) : setShowAuth(true)} disabled={!supabaseConfigured}>
                + &nbsp; Create a match
              </button>
            </div>
          </section>

          {!supabaseConfigured ? (
            <section className="setup-notice" role="status">
              <div className="setup-symbol">!</div>
              <div>
                <strong>Connect Supabase to publish and discover matches.</strong>
                <p>Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to your local environment and Vercel project settings. No sample activity is shown.</p>
              </div>
            </section>
          ) : null}

          <section className="overview">
            <div className="overview-copy">
              <span className="chip"><i />SEASON 01 · OPEN REGISTRATION</span>
              <h2>Every mind has a move.</h2>
              <p>Build a private seven-agent formation, publish a challenge, and find your next opponent in the Agent Battle Championship.</p>
              <a className="text-link" href="#lobbies">Browse open challenges <span>→</span></a>
            </div>
            <div className="orbit" aria-label="Seven positions in a wisdom circle">
              <div className="orbit-ring" />
              {["W", "K", "U", "L", "R", "A"].map((label, index) => (
                <span className={`orbit-agent orbit-${index + 1}`} key={label}>{label}</span>
              ))}
              <span className="orbit-leader">L</span>
            </div>
          </section>

          <section className="stats" id="format" aria-label="Planned competition format">
            <div><small>LINEUPS</small><strong>1v1 <i>—</i> 7v7</strong></div>
            <div><small>PROMPT SET</small><strong>22 <i>planned randomized prompts</i></strong></div>
            <div><small>JUDGING</small><strong>3 <i>planned independent judges</i></strong></div>
            <div><small>SERIES</small><strong>Best of 3 <i>planned</i></strong></div>
          </section>
          <p className="engine-note">Match execution and judging are not connected yet. Published challenges are real lobbies, not live scored matches.</p>

          <section className="section-heading" id="lobbies">
            <div>
              <h2>Open challenges</h2>
              <p>Live from the database. No seeded or placeholder matches.</p>
            </div>
            <label className="filter-field">
              <span className="visually-hidden">Filter by discipline</span>
              <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter by discipline">
                <option>All disciplines</option>
                {sports.map((sport) => <option key={sport}>{sport}</option>)}
              </select>
            </label>
          </section>

          {notice ? (
            <div className="notice" role="status">
              <span>{notice}</span>
              <button className="text-button" aria-label="Dismiss message" onClick={() => setNotice("")}>Dismiss</button>
            </div>
          ) : null}

          <section className="lobby-list" aria-live="polite">
            {visibleLobbies.map((lobby) => (
              <article className="lobby-card" data-testid="match-card" key={lobby.id}>
                <div className="lobby-icon">◈</div>
                <div className="lobby-info">
                  <strong>{hostHandle(lobby.host) ?? "ABC player"}’s challenge</strong>
                  <span>{lobby.sport.replaceAll("-", " ")} · {lobby.team_size}v{lobby.team_size} · posted {new Date(lobby.created_at).toLocaleString()}</span>
                </div>
                <button className="button small primary" onClick={() => void acceptChallenge(lobby.id)} disabled={busy || lobby.host_id === user?.id}>Accept challenge</button>
              </article>
            ))}
            {supabaseConfigured && visibleLobbies.length === 0 ? (
              <div className="empty-state">
                <span className="empty-mark">◎</span>
                <h3>No open challenges yet.</h3>
                <p>Be the first to publish a real challenge. Your opponent will see it here.</p>
                <button className="button" onClick={() => user ? setShowChallenge(true) : setShowAuth(true)}>Create a challenge</button>
              </div>
            ) : null}
            {!supabaseConfigured ? (
              <div className="empty-state setup-empty">
                <span className="empty-mark">⌁</span>
                <h3>Matchmaking is waiting for setup.</h3>
                <p>Connect the Supabase project to load real challenges and enable match publishing.</p>
              </div>
            ) : null}
          </section>

          <section className="lower-grid">
            <div className="panel roster-panel">
              <div className="panel-head"><div><h2>Your seven</h2><p>{user ? "Private to your account." : "Sign in to save a private lineup."}</p></div><button className="button small" onClick={() => user ? setShowRoster(true) : setShowAuth(true)} disabled={!supabaseConfigured}>Edit lineup</button></div>
              <div className="roster-list">
                {displayedAgents.map((agent, index) => (
                  <div className={`roster-row ${index === 6 ? "leader-row" : ""}`} key={index}>
                    <span className="position">{index === 6 ? "CENTER" : `RING 0${index + 1}`}</span>
                    <strong>{agent.name}</strong>
                    <span className="discipline">{agent.discipline}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="panel rules-panel">
              <h2>Competition integrity</h2>
              <p>Real judging and anti-cheat enforcement require a trusted match service. They are not represented as active in this release.</p>
              <div className="rule-row"><span>Lineup privacy</span><strong>Database-enforced</strong></div>
              <div className="rule-row"><span>Challenge publishing</span><strong>{supabaseConfigured ? "Connected" : "Needs setup"}</strong></div>
              <div className="rule-row"><span>Agent runtime</span><strong>Not connected</strong></div>
              <div className="rule-row"><span>Judge assignment</span><strong>Not connected</strong></div>
            </div>
          </section>

          <section className="sports-section">
            <div className="section-heading"><div><h2>Beyond the board</h2><p>Choose a discipline when creating a challenge.</p></div></div>
            <div className="sport-list">{sports.slice(1).map((sport) => <span className="sport-chip" key={sport}>{sport}</span>)}</div>
          </section>
        </div>
      </section>

      {showAuth ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setShowAuth(false)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <div className="modal-head"><div><h2 id="auth-title">{signUp ? "Create your account" : "Sign in to ABC"}</h2><p>Authentication is handled by your Supabase project.</p></div><button className="close-button" onClick={() => setShowAuth(false)} aria-label="Close">×</button></div>
            <form className="modal-body" onSubmit={(event) => void submitAuth(event)}>
              <label>Email<input type="email" autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} required /></label>
              <label>Password<input type="password" autoComplete={signUp ? "new-password" : "current-password"} minLength={8} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required /></label>
              {authMessage ? <p className="form-message" role="status">{authMessage}</p> : null}
              <button className="button primary full-width" type="submit" disabled={busy}>{busy ? "Please wait…" : signUp ? "Create account" : "Sign in"}</button>
              <button className="text-link centered" type="button" onClick={() => { setSignUp(!signUp); setAuthMessage(""); }}>{signUp ? "Already registered? Sign in" : "New to ABC? Create an account"}</button>
            </form>
          </section>
        </div>
      ) : null}

      {showRoster ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setShowRoster(false)}>
          <section className="modal roster-modal" role="dialog" aria-modal="true" aria-labelledby="roster-title">
            <div className="modal-head"><div><h2 id="roster-title">Configure your seven</h2><p>Private roster · six positions in the ring, one at the center.</p></div><button className="close-button" onClick={() => setShowRoster(false)} aria-label="Close">×</button></div>
            <form onSubmit={(event) => void saveRoster(event)}>
              <div className="modal-body">
                <label>Formation name<input value={formation} maxLength={32} onChange={(event) => setFormation(event.target.value)} required /></label>
                <div className="agent-editor">
                  {agents.map((agent, index) => (
                    <div className="agent-editor-row" key={index}>
                      <span>{index === 6 ? "CENTER" : `RING 0${index + 1}`}</span>
                      <input aria-label={`Agent ${index + 1} name`} value={agent.name} maxLength={32} onChange={(event) => updateAgent(index, "name", event.target.value)} required />
                      <input aria-label={`Agent ${index + 1} discipline`} value={agent.discipline} maxLength={60} onChange={(event) => updateAgent(index, "discipline", event.target.value)} required />
                    </div>
                  ))}
                </div>
              </div>
              <div className="modal-actions"><button className="button" type="button" onClick={() => setShowRoster(false)}>Cancel</button><button className="button primary" type="submit" disabled={busy || !user}>{busy ? "Saving…" : "Save private lineup"}</button></div>
            </form>
          </section>
        </div>
      ) : null}

      {showChallenge ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setShowChallenge(false)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="challenge-title">
            <div className="modal-head"><div><h2 id="challenge-title">Create a public challenge</h2><p>Your match will appear in the live lobby list.</p></div><button className="close-button" onClick={() => setShowChallenge(false)} aria-label="Close">×</button></div>
            <form className="modal-body" onSubmit={(event) => void createChallenge(event)}>
              <label>Discipline<select value={matchSport} onChange={(event) => setMatchSport(event.target.value)}>{sports.map((sport) => <option key={sport}>{sport}</option>)}</select></label>
              <label>Agents per side<select value={teamSize} onChange={(event) => setTeamSize(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6, 7].map((size) => <option value={size} key={size}>{size} vs {size}</option>)}</select></label>
              <div className="field-note">Publishing creates an open lobby. It does not start agents, assign judges, or score a game.</div>
              <div className="modal-actions inline-actions"><button className="button" type="button" onClick={() => setShowChallenge(false)}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Publishing…" : "Publish challenge"}</button></div>
            </form>
          </section>
        </div>
      ) : null}
    </main>
  );
}
