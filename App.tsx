/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Recycle, 
  Calendar, 
  MapPin, 
  MessageSquare, 
  Home, 
  PlusCircle, 
  Clock, 
  ChevronRight, 
  Send, 
  User, 
  Bot,
  Truck,
  Phone,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Navigation,
  LogOut,
  Trophy,
  BrainCircuit,
  Moon,
  Sun,
  Coins,
  TrendingUp,
  Award,
  Zap,
  Target,
  ArrowUpRight,
  BookOpen,
  ShieldCheck,
  Smartphone,
  Laptop,
  Cpu,
  Leaf,
  Search,
  ExternalLink,
  Filter,
  Loader2,
  Share2
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { chatWithEcoBot } from './services/gemini';
import { auth, googleProvider } from './lib/firebase';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { 
  subscribeToUserProfile, 
  subscribeToPickups, 
  addPickupToFirestore, 
  cancelPickupInFirestore, 
  updateUserImpactScore 
} from './lib/firestoreService';
import Markdown from 'react-markdown';

// --- Constants ---
// --- Types ---
interface Pickup {
  id: string;
  type: string;
  count: number;
  address: string;
  date: string;
  timeSlot: string;
  status: 'scheduled' | 'in-progress' | 'completed' | 'cancelled';
  createdAt: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

type View = 'home' | 'schedule' | 'locations' | 'pickups' | 'chat' | 'settings' | 'quiz' | 'leaderboard' | 'info';

interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  avatar?: string;
  isCurrentUser?: boolean;
}

const MOCK_LEADERBOARD: LeaderboardEntry[] = [
  { id: '1', name: 'Alex Green', score: 2450, avatar: 'https://picsum.photos/seed/alex/150/150' },
  { id: '2', name: 'Sarah Sustain', score: 1820, avatar: 'https://picsum.photos/seed/sarah/150/150' },
  { id: '3', name: 'Eco Warrior', score: 1560, avatar: 'https://picsum.photos/seed/warrior/150/150' },
  { id: '4', name: 'Nature Lover', score: 1240, avatar: 'https://picsum.photos/seed/nature/150/150' },
  { id: '5', name: 'Green Mike', score: 980, avatar: 'https://picsum.photos/seed/mike/150/150' },
];

// --- Components ---

function EcoBotLogo({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <div className="absolute inset-0 bg-white/20 rounded-full blur-sm animate-pulse"></div>
      <Bot className="w-full h-full relative z-10" />
      <div className="absolute -top-1 -right-1">
        <Leaf className="w-1/2 h-1/2 text-eco-300 fill-eco-300 animate-bounce" />
      </div>
    </div>
  );
}

export default function App() {
  const [activeView, setActiveView] = useState<View>('home');
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isBotTyping, setIsBotTyping] = useState(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [impactScore, setImpactScore] = useState(0);
  const [lastQuizAt, setLastQuizAt] = useState<number | null>(null);
  const [showTotalPoints, setShowTotalPoints] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('edrop_dark');
    if (saved !== null) return saved === 'true';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // Auth observer
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Theme observer
  useEffect(() => {
    localStorage.setItem('edrop_dark', isDarkMode.toString());
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Firestore Sync
  useEffect(() => {
    if (!user) {
      setPickups([]);
      setImpactScore(0);
      return;
    }

    const unsubProfile = subscribeToUserProfile(user.uid, (data) => {
      if (data) {
        if (typeof data.impactScore === 'number') setImpactScore(data.impactScore);
        if (data.lastQuizAt) setLastQuizAt(data.lastQuizAt.toMillis());
      }
    });

    const unsubPickups = subscribeToPickups(user.uid, (data) => {
      // Map server timestamps to numbers for the UI type
      const formattedPickups = data.map((p: any) => ({
        ...p,
        createdAt: p.createdAt?.toMillis() || Date.now()
      }));
      setPickups(formattedPickups);
    });

    const savedChat = localStorage.getItem(`edrop_chat_${user.uid}`);
    if (savedChat) setChatHistory(JSON.parse(savedChat));

    return () => {
      unsubProfile();
      unsubPickups();
    };
  }, [user]);

  // Save chat to local storage (chat is fine in local storage for now as it's not in the blueprint)
  useEffect(() => {
    if (!user) return;
    localStorage.setItem(`edrop_chat_${user.uid}`, JSON.stringify(chatHistory));
  }, [chatHistory, user]);

  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-closed-by-user') {
        setIsSigningIn(false);
        return;
      }
      setAuthError(error.message || "Login failed. Please try again.");
      console.error("Login failed", error);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setPickups([]);
      setChatHistory([]);
    } catch (error) {
      console.error("Sign out failed", error);
    }
  };

  const triggerTotalPointsDisplay = () => {
    setShowTotalPoints(true);
    setTimeout(() => setShowTotalPoints(false), 4000);
  };

  const addPickup = async (newPickup: Omit<Pickup, 'id' | 'status' | 'createdAt'>) => {
    const pointsMap: Record<string, number> = {
      'Smartphone': 50,
      'Laptop': 200,
      'Tablet': 100,
      'Desktop': 350,
      'Monitor': 150,
      'Battery': 30,
      'Other': 20
    };

    const earnedPoints = (pointsMap[newPickup.type] || 20) * newPickup.count;
    
    // Add locally first for instant feedback if desired, 
    // but onSnapshot usually handles this. 
    // We switch view to pickups where the user should see it.
    
    try {
      await addPickupToFirestore(newPickup);
      if (user) {
        await updateUserImpactScore(user.uid, earnedPoints);
      }
      // Give a tiny moment for DB to propagate or rely on switch
      setTimeout(() => setActiveView('pickups'), 100);
    } catch (error) {
      console.error("Failed to add pickup", error);
    }
  };

  const cancelPickup = async (id: string) => {
    await cancelPickupInFirestore(id);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-eco-50 dark:bg-black">
        <div className="flex flex-col items-center gap-4">
          <div className="p-4 bg-white dark:bg-black border border-eco-100 dark:border-eco-900/30 rounded-3xl animate-pulse shadow-sm">
            <Recycle className="text-eco-600 w-12 h-12" />
          </div>
          <p className="text-eco-900 dark:text-eco-100 font-display font-medium tracking-tight">Loading E-Drop...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-eco-50 dark:bg-black p-6">
        <div className="w-full max-w-md space-y-8 text-center">
          <div className="inline-flex p-5 bg-white dark:bg-black border border-eco-100 dark:border-eco-900/30 rounded-[2rem] shadow-xl shadow-eco-200/50 dark:shadow-none mb-4 transform hover:rotate-6 transition-transform">
            <Recycle className="text-eco-600 w-16 h-16" />
          </div>
          <div className="space-y-4">
            <h1 className="text-5xl font-display font-bold text-eco-900 dark:text-eco-50 tracking-tight leading-none">
              Welcome to <br />
              <span className="text-eco-600">E-Drop</span>
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-lg leading-relaxed">
              Your personal assistant for responsible electronics disposal. Schedule pickups, find centers, and learn more.
            </p>
          </div>
          
          <button 
            onClick={handleGoogleSignIn}
            disabled={isSigningIn}
            className="w-full flex items-center justify-center gap-4 bg-white dark:bg-black border-2 border-eco-100 dark:border-eco-900/30 hover:border-eco-500 dark:hover:border-eco-500 py-6 rounded-[2rem] text-xl font-bold text-eco-900 dark:text-eco-50 transition-all shadow-xl shadow-eco-100/50 dark:shadow-none group disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSigningIn ? (
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 border-4 border-eco-600 border-t-transparent rounded-full animate-spin"></div>
                <span>Signing in...</span>
              </div>
            ) : (
              <>
                <div className="w-8 h-8 flex items-center justify-center">
                  <svg viewBox="0 0 24 24" className="w-6 h-6">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                </div>
                Sign in with Google
              </>
            )}
          </button>
          
          {authError && (
            <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-900/30 rounded-2xl flex items-start gap-3 text-red-700 dark:text-red-400 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <p>{authError}</p>
            </div>
          )}
          
          <div className="pt-10 flex items-center justify-center gap-6">
            <div className="flex -space-x-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="w-10 h-10 rounded-full border-2 border-white dark:border-black bg-eco-100 dark:bg-eco-900/30 flex items-center justify-center">
                  <User className="w-5 h-5 text-eco-600" />
                </div>
              ))}
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">Join 500+ Eco Citizens</p>
          </div>
        </div>
        
        {/* Simple Theme Toggle at bottom of Login */}
        <button 
          onClick={() => setIsDarkMode(!isDarkMode)}
          className="fixed bottom-10 right-10 p-4 bg-white dark:bg-black border border-eco-100 dark:border-eco-900/30 rounded-2xl shadow-lg text-eco-600"
        >
          {isDarkMode ? <Recycle className="w-6 h-6 rotate-180 transition-transform duration-500" /> : <Recycle className="w-6 h-6 transition-transform duration-500" />}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-eco-50 dark:bg-black transition-colors duration-300">
      <AnimatePresence>
        {showTotalPoints && (
          <motion.div
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-[100] px-8 py-4 bg-eco-600 text-white rounded-full shadow-2xl font-display font-bold text-2xl flex items-center gap-3 border-2 border-white/20"
          >
            <Coins className="w-8 h-8 fill-white/20" />
            Total Impact Points: {impactScore.toLocaleString()}
          </motion.div>
        )}
      </AnimatePresence>
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between p-4 bg-white dark:bg-black border-b border-eco-100 dark:border-eco-900/30 z-20">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-eco-600 rounded-lg">
            <Recycle className="text-white w-5 h-5" />
          </div>
          <span className="font-display font-bold text-xl text-eco-900 dark:text-eco-100">E-Drop</span>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setActiveView('settings')}
            className="flex items-center gap-2 p-1 pr-3 rounded-full border border-eco-200 dark:border-eco-900/30 bg-eco-50 dark:bg-black transition-all"
          >
            <div className="w-8 h-8 bg-eco-600 rounded-full flex items-center justify-center text-white text-xs font-bold overflow-hidden">
              {user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : user.displayName?.charAt(0).toUpperCase()}
            </div>
            <span className="text-xs font-bold text-eco-900 dark:text-eco-100 truncate max-w-[60px]">{user.displayName?.split(' ')[0]}</span>
          </button>
        </div>
      </div>

      {/* Navigation Sidebar */}
      <nav className="fixed bottom-0 left-0 w-full md:relative md:w-64 bg-white/95 dark:bg-black/95 backdrop-blur-md md:bg-white md:dark:bg-black border-t md:border-t-0 md:border-r border-eco-100 dark:border-eco-900/30 px-2 py-3 md:p-8 z-30 flex md:flex-col justify-start md:justify-start gap-1 md:gap-4 shadow-[0_-10px_30px_-5px_rgba(0,0,0,0.1)] md:shadow-none overflow-x-auto md:overflow-x-visible flex-nowrap scrollbar-hide scroll-smooth snap-x snap-mandatory">
        <div className="hidden md:flex items-center gap-3 mb-10 px-2 text-eco-900 dark:text-eco-100">
          <motion.div 
            whileHover={{ rotate: 180 }}
            className="p-2 bg-eco-600 rounded-xl shadow-lg shadow-eco-200 dark:shadow-eco-900/20"
          >
            <Recycle className="text-white w-6 h-6" />
          </motion.div>
          <span className="font-display font-bold text-2xl tracking-tight">E-Drop</span>
        </div>

        <NavLink 
          icon={<Home />} 
          label="Home" 
          active={activeView === 'home'} 
          onClick={() => setActiveView('home')} 
        />
        <NavLink 
          icon={<PlusCircle />} 
          label="Schedule" 
          active={activeView === 'schedule'} 
          onClick={() => setActiveView('schedule')} 
        />
        <NavLink 
          icon={<Truck />} 
          label="Pickups" 
          active={activeView === 'pickups'} 
          onClick={() => setActiveView('pickups')} 
        />
        <NavLink 
          icon={<Trophy />} 
          label="Rankings" 
          active={activeView === 'leaderboard'} 
          onClick={() => setActiveView('leaderboard')} 
        />
        <NavLink 
          icon={<BrainCircuit />} 
          label="Eco Quiz" 
          active={activeView === 'quiz'} 
          onClick={() => setActiveView('quiz')} 
        />
        <NavLink 
          icon={<MapPin />} 
          label="Locations" 
          active={activeView === 'locations'} 
          onClick={() => setActiveView('locations')} 
        />
        <NavLink 
          icon={<EcoBotLogo className={activeView === 'chat' ? 'text-white' : 'text-eco-600'} />} 
          label="EcoBot" 
          active={activeView === 'chat'} 
          onClick={() => setActiveView('chat')} 
        />
        <NavLink 
          icon={<BookOpen />} 
          label="E-Info" 
          active={activeView === 'info'} 
          onClick={() => setActiveView('info')} 
        />
        <NavLink 
          icon={isDarkMode ? <Sun className="text-amber-400" /> : <Moon className="text-blue-600" />} 
          label={isDarkMode ? "Light Mode" : "Dark Mode"} 
          active={false} 
          onClick={() => setIsDarkMode(!isDarkMode)} 
        />
        <div className="hidden md:block mt-auto pt-8 border-t border-eco-100 dark:border-eco-900/30">
          <NavLink 
            icon={<User />} 
            label="Profile" 
            active={activeView === 'settings'} 
            onClick={() => setActiveView('settings')} 
          />
        </div>
        <div className="md:hidden w-12 shrink-0 h-4" aria-hidden="true" /> {/* Spacer for mobile scrolling */}
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 p-4 md:p-10 mb-20 md:mb-0 overflow-y-auto relative bg-eco-50 dark:bg-black transition-colors duration-300">
        {/* Desktop Profile Badge */}
        <div className="hidden md:flex absolute top-10 right-10 z-10">
          <button 
            onClick={() => setActiveView('settings')}
            className="flex items-center gap-3 p-1.5 pr-5 bg-white dark:bg-black border border-eco-100 dark:border-eco-900/30 rounded-full shadow-sm hover:shadow-md hover:border-eco-300 dark:hover:border-eco-700 transition-all group"
          >
            <div className="w-10 h-10 bg-eco-600 rounded-full flex items-center justify-center text-white font-bold group-hover:scale-105 transition-transform shadow-sm overflow-hidden">
              {user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : user.displayName?.charAt(0).toUpperCase()}
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-eco-600 uppercase tracking-widest leading-none mb-1">Eco Citizen</p>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-none">
                {user.displayName || "Eco Member"}
              </p>
            </div>
          </button>
        </div>

        <AnimatePresence mode="wait">
          {activeView === 'home' && (
            <HomeView 
              key="home" 
              userName={user.displayName || 'Eco Member'}
              pickups={pickups} 
              impactScore={impactScore}
              onScheduleClick={() => setActiveView('schedule')}
              onLocationsClick={() => setActiveView('locations')}
              onLeaderboardClick={() => setActiveView('leaderboard')}
              onChatClick={() => setActiveView('chat')}
            />
          )}
          {activeView === 'schedule' && (
            <ScheduleView key="schedule" onSubmit={addPickup} />
          )}
          {activeView === 'pickups' && (
            <PickupsView key="pickups" pickups={pickups} onCancel={cancelPickup} />
          )}
          {activeView === 'quiz' && (
            <QuizView 
              key="quiz" 
              lastQuizAt={lastQuizAt}
              onQuizComplete={(points) => {
                if (user) {
                  updateUserImpactScore(user.uid, points, true);
                  triggerTotalPointsDisplay();
                }
              }} 
            />
          )}
          {activeView === 'leaderboard' && (
            <LeaderboardView key="leaderboard" currentUser={{ name: user.displayName || 'You', score: impactScore, avatar: user.photoURL || undefined }} />
          )}
          {activeView === 'locations' && (
            <LocationsView key="locations" onNavigateToSchedule={() => setActiveView('schedule')} />
          )}
          {activeView === 'settings' && (
            <SettingsView 
              key="settings" 
              user={user} 
              isDarkMode={isDarkMode}
              onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
              onSignOut={handleSignOut}
              impactScore={impactScore}
            />
          )}
          {activeView === 'chat' && (
            <ChatView 
              key="chat" 
              history={chatHistory} 
              onSendMessage={async (msg) => {
                const userMsg: ChatMessage = { id: Date.now().toString(), role: 'user', text: msg };
                setChatHistory(prev => [...prev, userMsg]);
                setIsBotTyping(true);
                
                const response = await chatWithEcoBot(msg, chatHistory.map(h => ({ 
                  role: h.role, 
                  parts: [{ text: h.text }] 
                })));
                
                const botMsg: ChatMessage = { id: (Date.now() + 1).toString(), role: 'model', text: response };
                setChatHistory(prev => [...prev, botMsg]);
                setIsBotTyping(false);
              }}
              isTyping={isBotTyping}
              onClear={() => setChatHistory([])}
            />
          )}
          {activeView === 'info' && (
            <InfoView key="info" onStartRecycling={() => setActiveView('locations')} />
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

// --- Sub-Views ---

function HomeView({ userName, pickups, impactScore, onScheduleClick, onLocationsClick, onLeaderboardClick, onChatClick }: { key?: string, userName: string, pickups: Pickup[], impactScore: number, onScheduleClick: () => void, onLocationsClick: () => void, onLeaderboardClick: () => void, onChatClick: () => void }) {
  const activePickups = pickups.filter(p => p.status === 'scheduled' || p.status === 'in-progress');

  const [botMessage, setBotMessage] = useState("");
  const messages = [
    "Hi! How may I help you today?",
    "Ready to save the planet?",
    "Your old electronics miss you!",
    "Let's turn that e-waste into gold!",
    "Need help finding a center?",
    "I'm here to help with your recycle journey!"
  ];

  useEffect(() => {
    setBotMessage(messages[Math.floor(Math.random() * messages.length)]);
  }, []);

  return (
    <motion.div 
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ type: "spring", damping: 20, stiffness: 100 }}
      className="max-w-4xl mx-auto space-y-8"
      id="home-view"
    >
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-4">
          <div className="flex flex-col gap-4">
            <h1 className="text-4xl md:text-5xl font-display font-bold text-eco-900 dark:text-eco-50 leading-tight">
              {userName ? `Welcome, ${userName}!` : "Give your electronics"} <br />
              <span className="text-eco-600">{userName ? "Let's recycle today." : "a second life."}</span>
            </h1>
            
            <motion.button 
              whileHover={{ scale: 1.05, x: 5 }}
              whileTap={{ scale: 0.95 }}
              onClick={onChatClick}
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="flex items-center gap-3 bg-white dark:bg-eco-900/20 p-3 pr-6 rounded-[2rem] border border-eco-100 dark:border-eco-900/30 w-fit shadow-sm hover:border-eco-500 transition-colors cursor-pointer group text-left"
            >
              <div className="w-10 h-10 bg-eco-600 rounded-full flex items-center justify-center text-white shrink-0 shadow-lg group-hover:bg-eco-500 transition-colors">
                <EcoBotLogo className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-eco-950 dark:text-eco-100 italic">
                "{botMessage}"
              </p>
            </motion.button>
          </div>
          <p className="text-lg text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
            The easiest way to dispose of your e-waste responsibly. Schedule a doorstep pickup or find centers near you.
          </p>
        </div>

        <div 
          onClick={onLeaderboardClick}
          className="bg-white dark:bg-black p-6 rounded-[2.5rem] border border-eco-100 dark:border-eco-900/30 shadow-xl shadow-eco-100/50 dark:shadow-none flex items-center gap-6 cursor-pointer group hover:border-eco-500 transition-all"
        >
          <div className="relative">
            <div className="w-16 h-16 bg-eco-600 rounded-full flex items-center justify-center text-white shadow-lg group-hover:scale-110 transition-transform">
              <Zap className="w-8 h-8 fill-white/20" />
            </div>
          </div>
          <div>
            <p className="text-[10px] font-bold text-eco-600 uppercase tracking-widest mb-1">Impact Score</p>
            <p className="text-3xl font-display font-bold text-eco-900 dark:text-eco-50 leading-none">{impactScore.toLocaleString()}</p>
            <div className="flex items-center gap-1 mt-1 text-slate-400 text-[10px]">
              <TrendingUp className="w-3 h-3 text-green-500" />
              <span>+12% this week</span>
            </div>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-black p-8 rounded-3xl shadow-sm border border-eco-100 dark:border-eco-900/30 flex flex-col justify-between group hover:shadow-md transition-shadow">
          <div className="space-y-4">
            <div className="w-12 h-12 bg-eco-100 dark:bg-eco-900/30 rounded-2xl flex items-center justify-center text-eco-600 dark:text-eco-400 group-hover:scale-110 transition-transform">
              <PlusCircle className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-display font-bold text-eco-900 dark:text-eco-50">Schedule Pickup</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">Professional collection from your doorstep.</p>
          </div>
          <button 
            onClick={onScheduleClick}
            className="mt-8 flex items-center justify-center gap-2 w-full bg-eco-600 hover:bg-eco-700 text-white font-semibold py-3 rounded-2xl transition-colors shadow-lg shadow-eco-200 dark:shadow-none"
          >
            Start <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-eco-900 dark:bg-eco-950 p-8 rounded-3xl shadow-sm flex flex-col justify-between text-white group hover:shadow-md transition-shadow border dark:border-eco-900/30">
          <div className="space-y-4">
            <div className="w-12 h-12 bg-white/10 rounded-2xl flex items-center justify-center text-eco-100 group-hover:scale-110 transition-transform">
              <MapPin className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-display font-bold">Drop-off</h3>
            <p className="text-sm text-eco-100/70">Find nearest certified recycling centers.</p>
          </div>
          <button 
            onClick={onLocationsClick}
            className="mt-8 flex items-center justify-center gap-2 w-full bg-white text-eco-900 hover:bg-eco-50 font-semibold py-3 rounded-2xl transition-colors shadow-lg"
          >
            Map <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white dark:bg-black p-8 rounded-3xl shadow-sm border border-eco-100 dark:border-eco-900/30 flex flex-col justify-between group hover:shadow-md transition-shadow">
          <div className="space-y-4">
            <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center text-blue-600 dark:text-blue-400 group-hover:scale-110 transition-transform">
              <MessageSquare className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-display font-bold text-eco-900 dark:text-eco-50">Ask EcoBot</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">Get instant answers about e-waste disposal.</p>
          </div>
          <button 
            onClick={onChatClick}
            className="mt-8 flex items-center justify-center gap-2 w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-2xl transition-all shadow-lg shadow-blue-200 dark:shadow-none"
          >
            Chat <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {activePickups.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-display font-bold text-eco-900 dark:text-eco-100">Live Tracker</h2>
            <button onClick={() => window.location.hash = 'pickups'} className="text-xs font-bold text-eco-600 uppercase tracking-widest hover:underline">View All</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activePickups.slice(0, 2).map((pickup) => (
              <div key={pickup.id} className="bg-white dark:bg-black p-5 rounded-3xl border border-eco-100 dark:border-eco-900/30 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow group">
                <div className="w-12 h-12 bg-eco-50 dark:bg-eco-900/20 rounded-2xl flex items-center justify-center text-eco-600 dark:text-eco-400 border dark:border-eco-900/10 group-hover:scale-110 transition-transform">
                  <Truck className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-eco-900 dark:text-eco-100 truncate">{pickup.type}</p>
                  <div className="flex items-center gap-2 text-xs text-eco-600 dark:text-eco-400 font-bold tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <ETAIndicator createdAt={pickup.createdAt} />
                  </div>
                </div>
                <div className="flex flex-col items-end">
                   <div className="w-2 h-2 bg-green-500 rounded-full animate-ping"></div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="bg-white dark:bg-black p-6 rounded-2xl border border-eco-200 dark:border-eco-900/30 flex items-center gap-6 shadow-sm overflow-hidden relative group">
        <div className="absolute top-0 right-0 w-32 h-32 bg-eco-600/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-700"></div>
        <div className="p-4 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 rounded-2xl relative z-10">
          <AlertCircle className="w-8 h-8" />
        </div>
        <div className="relative z-10">
          <h4 className="font-bold text-slate-900 dark:text-slate-100 text-lg">Data Privacy Tip</h4>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg leading-relaxed">Remember to factory reset and wipe your personal data from devices before recycling. Safety first!</p>
        </div>
      </div>

      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        className="bg-gradient-to-br from-purple-600 via-pink-500 to-amber-500 p-[2px] rounded-[2.5rem] shadow-xl group cursor-help transition-transform hover:-rotate-1"
      >
        <div className="bg-white dark:bg-black rounded-[2.4rem] p-8 flex flex-col md:flex-row items-center gap-8 relative overflow-hidden">
          <div className="absolute -top-10 -right-10 w-40 h-40 bg-white/10 rounded-full blur-3xl group-hover:bg-purple-500/10 transition-colors"></div>
          <div className="relative z-10 p-5 bg-gradient-to-br from-purple-100 to-pink-100 dark:from-purple-900/40 dark:to-pink-900/40 rounded-3xl text-purple-600 dark:text-purple-300">
            <BrainCircuit className="w-12 h-12 animate-pulse" />
          </div>
          <div className="relative z-10 flex-1 text-center md:text-left space-y-2">
            <h4 className="font-display font-black text-2xl text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-pink-500 uppercase tracking-tighter">Did You Know?</h4>
            <p className="text-slate-700 dark:text-slate-200 font-bold leading-relaxed text-lg">
              <span className="text-eco-600 font-black">Delhi</span>, specifically the suburb of <span className="italic underline decoration-pink-500 underline-offset-4">Seelampur</span>, is widely recognized as having the highest concentration of e-waste dismantling and recycling activity in India.
            </p>
          </div>
          <div className="relative z-10 shrink-0">
             <div className="px-4 py-2 bg-slate-900 text-white dark:bg-white dark:text-slate-900 rounded-full text-[10px] font-black tracking-[0.2em] uppercase">E-Waste Capital</div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function SettingsView({ user, isDarkMode, onToggleDarkMode, onSignOut, impactScore }: { key?: string, user: FirebaseUser, isDarkMode: boolean, onToggleDarkMode: () => void, onSignOut: () => void, impactScore: number }) {
  // Mock calculations for environmental impact
  const co2Saved = (impactScore * 0.12).toFixed(1);
  const treesEquivalent = (impactScore / 500).toFixed(1);
  const mineralsRecovered = (impactScore * 0.05).toFixed(1);

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.05 }}
      transition={{ duration: 0.3 }}
      className="max-w-2xl mx-auto space-y-6 pb-20"
      id="settings-view"
    >
      <div className="bg-white dark:bg-black rounded-3xl p-8 shadow-sm border border-eco-100 dark:border-eco-900/30">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 bg-eco-100 dark:bg-eco-900/10 rounded-full flex items-center justify-center text-eco-600 dark:text-eco-400 overflow-hidden ring-4 ring-eco-50 dark:ring-eco-950 shadow-inner">
              {user.photoURL ? <img src={user.photoURL} alt="" className="w-full h-full object-cover" /> : <User className="w-10 h-10" />}
            </div>
            <div>
              <h2 className="text-3xl font-display font-black text-eco-900 dark:text-eco-50 leading-none mb-1">
                Hi, {user.displayName?.split(' ')[0] || "Eco Hero"}!
              </h2>
              <p className="text-slate-500 dark:text-slate-400 font-medium">Ready to save the planet today?</p>
            </div>
          </div>
          <div className="flex flex-col items-end">
            <div className="px-4 py-2 bg-eco-600 text-white rounded-2xl font-black text-xl shadow-lg shadow-eco-200 dark:shadow-none animate-bounce-slow">
              {impactScore} <span className="text-xs uppercase opacity-80">pts</span>
            </div>
            <p className="text-[10px] font-bold text-eco-600 uppercase tracking-widest mt-2">Lifetime Impact</p>
          </div>
        </div>

        <div className="mb-8 p-6 bg-gradient-to-br from-eco-900 to-eco-950 rounded-[2rem] text-white overflow-hidden relative">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl -mr-32 -mt-32"></div>
          <h4 className="font-display font-bold text-xl mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-eco-400" /> Your Earth Impact
          </h4>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center">
              <p className="text-2xl font-black text-eco-400">{co2Saved}kg</p>
              <p className="text-[10px] uppercase font-bold text-white/60">CO2 Offset</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-black text-eco-400">{treesEquivalent}</p>
              <p className="text-[10px] uppercase font-bold text-white/60">Trees Equivalent</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-black text-eco-400">{mineralsRecovered}g</p>
              <p className="text-[10px] uppercase font-bold text-white/60">Minerals Saved</p>
            </div>
          </div>
          <div className="mt-6 pt-6 border-t border-white/10">
            <p className="text-xs italic text-white/80 leading-relaxed font-medium">
              "You are part of the solution. Every device you recycle prevents toxic leakages into groundwater."
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="p-5 bg-eco-50 dark:bg-eco-900/10 rounded-2xl border border-eco-100 dark:border-slate-800 flex flex-col justify-between group">
              <div>
                <Award className="w-6 h-6 text-eco-600 mb-3 group-hover:rotate-12 transition-transform" />
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Impact Level</p>
                <p className="text-xl font-black text-eco-900 dark:text-eco-100">Bronze Warrior</p>
              </div>
              <div className="mt-4 w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${(impactScore % 1000) / 10}%` }}
                  className="h-full bg-eco-600"
                ></motion.div>
              </div>
            </div>
            <div className="p-5 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <Zap className="w-6 h-6 text-amber-500 mb-3" />
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Next Badge</p>
                <p className="text-xl font-black text-slate-900 dark:text-slate-100">Silver Recycler</p>
              </div>
              <p className="text-[10px] font-bold text-eco-600 mt-2">{1000 - (impactScore % 1000)} pts to go!</p>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-slate-900 p-6 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Calendar className="w-5 h-5 text-slate-400" />
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Member Since</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 italic">January 2026</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-eco-600" />
              <p className="text-xs font-bold text-eco-600 uppercase tracking-widest">Verified Account</p>
            </div>
          </div>

          <div className="pt-4 space-y-3">
            <button 
              onClick={onToggleDarkMode}
              className="w-full flex items-center justify-between p-4 bg-slate-100 dark:bg-slate-800 rounded-2xl font-bold transition-all hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <div className="flex items-center gap-3">
                {isDarkMode ? <Sun className="w-5 h-5 text-amber-500" /> : <Moon className="w-5 h-5 text-eco-600" />}
                <span>{isDarkMode ? 'Light Mode' : 'Dark Mode'}</span>
              </div>
              <div className={`w-10 h-5 rounded-full p-1 transition-colors ${isDarkMode ? 'bg-eco-600' : 'bg-slate-300'}`}>
                <div className={`w-3 h-3 bg-white rounded-full transition-transform ${isDarkMode ? 'translate-x-5' : 'translate-x-0'}`}></div>
              </div>
            </button>
            <button 
              onClick={onSignOut}
              className="w-full flex items-center justify-center gap-2 bg-red-50 hover:bg-red-100 dark:bg-red-900/10 dark:hover:bg-red-900/20 text-red-600 font-black py-4 rounded-2xl transition-all"
            >
              <LogOut className="w-5 h-5" /> Sign Out
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function ScheduleView({ onSubmit }: { key?: string, onSubmit: (p: Omit<Pickup, 'id' | 'status' | 'createdAt'>) => void }) {
  const [formData, setFormData] = useState({
    type: 'Smartphones / Tablets',
    count: 1,
    address: '',
    date: '',
    timeSlot: 'Morning (9 AM - 12 PM)'
  });

  const categories = [
    'Smartphones / Tablets',
    'Laptops / Computers',
    'Kitchen Appliances',
    'Batteries / Power-banks',
    'Cables / Chargers',
    'Monitors / TVs',
    'Other Electronics'
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.address || !formData.date) return;
    onSubmit(formData);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, x: 50, scale: 0.9 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: -50, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 100, damping: 15 }}
      className="max-w-2xl mx-auto"
      id="schedule-view"
    >
      <div className="bg-white dark:bg-black rounded-3xl p-8 shadow-sm border border-eco-100 dark:border-eco-900/30">
        <h2 className="text-3xl font-display font-bold text-eco-900 dark:text-eco-50 mb-6">Schedule a Pickup</h2>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">What are we picking up?</label>
            <select 
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              className="w-full p-4 bg-eco-50 dark:bg-black border border-eco-100 dark:border-eco-900/20 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-eco-500 outline-none transition-shadow"
            >
              {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Quantity</label>
              <input 
                type="number" 
                min="1"
                value={isNaN(formData.count) ? "" : formData.count}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  setFormData({ ...formData, count: isNaN(val) ? 0 : val });
                }}
                className="w-full p-4 bg-eco-50 dark:bg-slate-800 border border-eco-100 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-eco-500 outline-none"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Preferred Date</label>
              <input 
                type="date" 
                required
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full p-4 bg-eco-50 dark:bg-slate-800 border border-eco-100 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-eco-500 outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Time Slot</label>
            <div className="grid grid-cols-2 gap-3">
              {['Morning (9 AM - 12 PM)', 'Afternoon (1 PM - 5 PM)'].map(slot => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setFormData({ ...formData, timeSlot: slot })}
                  className={`p-3 text-sm font-medium rounded-xl border transition-all ${
                    formData.timeSlot === slot 
                      ? 'bg-eco-600 border-eco-600 text-white shadow-md' 
                      : 'bg-white dark:bg-black border-eco-100 dark:border-eco-900/30 text-slate-600 dark:text-slate-400 hover:border-eco-300 dark:hover:border-eco-700'
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Pickup Address</label>
            <textarea 
              required
              placeholder="House no, Street, Area, City"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className="w-full p-4 h-32 bg-eco-50 dark:bg-black border border-eco-100 dark:border-eco-900/20 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-eco-500 outline-none resize-none"
            />
          </div>

          <button 
            type="submit"
            className="w-full bg-eco-900 dark:bg-eco-600 text-white font-bold py-5 rounded-2xl hover:bg-black dark:hover:bg-eco-700 transition-colors shadow-lg shadow-eco-100 dark:shadow-none"
          >
            Confirm Appointment
          </button>
        </form>
      </div>
    </motion.div>
  );
}

function PickupsView({ pickups, onCancel }: { key?: string, pickups: Pickup[], onCancel: (id: string) => void }) {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.4 }}
      className="max-w-4xl mx-auto space-y-6"
      id="pickups-view"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-display font-bold text-eco-900 dark:text-eco-50">My Requests</h2>
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{pickups.length} total</span>
      </div>

      {pickups.length === 0 ? (
        <div className="bg-white dark:bg-black rounded-3xl p-20 text-center border border-eco-100 dark:border-eco-900/30 shadow-sm">
          <div className="w-20 h-20 bg-eco-50 dark:bg-black/40 rounded-full flex items-center justify-center mx-auto mb-6 text-eco-400">
            <Truck className="w-10 h-10" />
          </div>
          <h3 className="text-2xl font-display font-bold text-eco-900 dark:text-eco-50 mb-2">No pickups scheduled yet</h3>
          <p className="text-slate-500 dark:text-slate-400">Your recycling journey starts here.</p>
        </div>
      ) : (
        <div className="grid gap-6">
          {pickups.slice().sort((a, b) => b.createdAt - a.createdAt).map((pickup) => (
            <motion.div 
              layout
              key={pickup.id} 
              className={`bg-white dark:bg-black rounded-3xl p-6 md:p-8 border-2 transition-all shadow-sm flex flex-col gap-6 ${
                pickup.status === 'cancelled' ? 'opacity-60 grayscale-[0.5] border-slate-100 dark:border-slate-800' : 
                'border-eco-100 dark:border-eco-900/30 hover:border-eco-500 dark:hover:border-eco-500 shadow-xl shadow-eco-100/50 dark:shadow-none'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-start gap-5">
                  <div className={`p-4 rounded-[1.5rem] flex items-center justify-center shadow-lg ${
                    pickup.status === 'completed' ? 'bg-eco-600 text-white' : 
                    pickup.status === 'cancelled' ? 'bg-slate-200 dark:bg-slate-800 text-slate-500' : 'bg-eco-900 dark:bg-eco-600 text-white'
                  }`}>
                    {pickup.status === 'completed' ? <CheckCircle2 className="w-6 h-6" /> : <Truck className="w-6 h-6" />}
                  </div>
                  <div>
                    <h4 className="font-display font-bold text-eco-900 dark:text-eco-100 text-xl md:text-2xl">{pickup.type}</h4>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                       <p className="text-sm font-bold text-eco-600 uppercase tracking-widest">{pickup.count} {pickup.count === 1 ? 'unit' : 'units'}</p>
                       <span className="text-slate-300 dark:text-slate-700 hidden md:block">•</span>
                       <div className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">
                         <Calendar className="w-4 h-4 text-eco-500" /> {pickup.date}
                       </div>
                       <span className="text-slate-300 dark:text-slate-700 hidden md:block">•</span>
                       <div className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">
                         <Clock className="w-4 h-4 text-eco-500" /> {pickup.timeSlot}
                       </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-4 border-t md:border-t-0 pt-4 md:pt-0 border-slate-50 dark:border-eco-900/10">
                  <div className={`px-4 py-2 rounded-2xl text-xs font-bold uppercase tracking-[0.1em] shadow-sm ${
                    pickup.status === 'scheduled' ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400' :
                    pickup.status === 'in-progress' ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400' :
                    pickup.status === 'completed' ? 'bg-eco-100 dark:bg-eco-900/40 text-eco-700 dark:text-eco-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}>
                    {pickup.status.replace('-', ' ')}
                  </div>
                  {pickup.status === 'scheduled' && (
                    <button 
                      onClick={() => onCancel(pickup.id)}
                      className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 text-sm font-bold flex items-center gap-2 p-2 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-xl transition-all"
                    >
                      <Trash2 className="w-4 h-4" /> Cancel Request
                    </button>
                  )}
                </div>
              </div>

              {(pickup.status === 'scheduled' || pickup.status === 'in-progress') && (
                <div className="p-6 bg-slate-50 dark:bg-eco-950/20 rounded-2xl border border-slate-100 dark:border-eco-900/20 relative overflow-hidden group">
                   <div className="absolute top-0 right-0 p-4 opacity-[0.03] group-hover:opacity-[0.05] transition-opacity">
                     <Clock className="w-24 h-24 rotate-[-15deg]" />
                   </div>
                   <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                     <div className="space-y-1">
                        <p className="text-[10px] font-bold text-eco-600 uppercase tracking-widest">Driver Assignment</p>
                        <h5 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                           <Truck className="w-4 h-4" /> Eco-Collector On the Way
                        </h5>
                     </div>
                     <div className="flex flex-col md:items-end">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">ETA Arrival</p>
                        <div className="text-2xl font-display font-bold text-eco-600 tabular-nums">
                           <ETAIndicator createdAt={pickup.createdAt} />
                        </div>
                     </div>
                   </div>
                   <div className="w-full bg-slate-200 dark:bg-eco-900/20 h-3 rounded-full overflow-hidden shadow-inner">
                      <motion.div 
                        initial={{ width: "10%" }}
                        animate={{ width: "35%" }}
                        transition={{ duration: 2, repeat: Infinity, repeatType: "reverse" }}
                        className="bg-eco-500 h-full rounded-full shadow-[0_0_12px_rgba(22,163,74,0.3)]"
                      />
                   </div>
                </div>
              )}

              <div className="p-4 bg-eco-50/50 dark:bg-black/20 rounded-2xl border border-eco-100/50 dark:border-eco-900/10 flex items-start gap-4">
                 <div className="w-10 h-10 bg-white dark:bg-eco-900/10 rounded-xl flex items-center justify-center text-eco-600 shadow-sm border border-eco-100/50 dark:border-eco-900/20">
                    <MapPin className="w-5 h-5" />
                 </div>
                 <div className="flex-1">
                    <p className="text-[10px] font-bold text-eco-600 uppercase tracking-widest mb-1">Collection Address</p>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300 leading-relaxed">{pickup.address}</p>
                 </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

// --- Helper for Leaflet View Correction ---
function ChangeView({ center, zoom }: { center: [number, number], zoom: number }) {
  const map = useMap();
  React.useEffect(() => {
    map.setView(center, zoom);
  }, [center, zoom, map]);
  return null;
}

// --- Leaflet Custom Icons ---
const LeafletIcon = L.divIcon({
  className: 'custom-eco-marker',
  html: `<div style="background-color: #16a34a; width: 34px; height: 34px; border-radius: 12px; border: 3px solid white; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.15); transform: rotate(45deg);"><div style="transform: rotate(-45deg); display: flex; align-items: center; justify-content: center; width: 100%; height: 100%;"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg></div></div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 34]
});

const UserIcon = L.divIcon({
  className: 'user-marker',
  html: `<div style="background-color: #3b82f6; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.2); position: relative;"><div style="position: absolute; inset: -3px; border-radius: 50%; border: 3px solid #3b82f6; animation: user-pulse 2s infinite;"></div></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

function LocationsView({ onNavigateToSchedule }: { onNavigateToSchedule: () => void }) {
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [centers, setCenters] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [radius, setRadius] = useState(10000); // 10km
  const [selectedCenter, setSelectedCenter] = useState<any | null>(null);
  const [manualCity, setManualCity] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  const scrollToTop = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const fetchCenters = async (lat: number, lon: number, r: number) => {
    setLoading(true);
    setError(null);
    try {
      const query = `[out:json];(node["amenity"="recycling"](around:${r},${lat},${lon});way["amenity"="recycling"](around:${r},${lat},${lon});node["recycling:electronic"="yes"](around:${r},${lat},${lon});way["recycling:electronic"="yes"](around:${r},${lat},${lon}););out center;`;
      const res = await fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`);
      if (!res.ok) throw new Error('Network response was not ok');
      const data = await res.json();
      const results = data.elements.map((el: any) => {
        const cLat = el.lat || el.center.lat;
        const cLon = el.lon || el.center.lon;
        return {
          id: el.id,
          name: el.tags.name || el.tags.operator || el.tags.brand || "E-Waste Collection Point",
          address: el.tags["addr:street"] ? `${el.tags["addr:housenumber"] || ''} ${el.tags["addr:street"]}, ${el.tags["addr:city"] || ''}` : "Identified Recycling Unit",
          lat: cLat,
          lon: cLon,
          distance: calculateDistance(lat, lon, cLat, cLon),
          phone: el.tags.phone || el.tags["contact:phone"] || el.tags["phone:recycling"],
          hours: el.tags.opening_hours || "Contact for hours",
          website: el.tags.website || el.tags["contact:website"]
        };
      }).sort((a: any, b: any) => a.distance - b.distance);
      setCenters(results);
    } catch (err) {
      setError("Failed to fetch nearby center data. Please check your connection.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const requestLocation = () => {
    if (navigator.geolocation) {
      setLoading(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc: [number, number] = [pos.coords.latitude, pos.coords.longitude];
          setUserLocation(loc);
          fetchCenters(loc[0], loc[1], radius);
        },
        () => {
          setError("Location access denied. Please enter a city manually to find centers.");
          setLoading(false);
        },
        { enableHighAccuracy: true }
      );
    } else {
      setError("Geolocation is not supported by your browser.");
    }
  };

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCity.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(manualCity)}`);
      const data = await res.json();
      if (data.length > 0) {
        const loc: [number, number] = [parseFloat(data[0].lat), parseFloat(data[0].lon)];
        setUserLocation(loc);
        fetchCenters(loc[0], loc[1], radius);
      } else {
        setError("City not found. Try searching for a nearby landmark or city.");
      }
    } catch (err) {
      setError("Location search service unavailable.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    requestLocation();
  }, []);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="max-w-6xl mx-auto space-y-6 pb-20"
      id="locations-view"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1">
          <h2 className="text-4xl font-display font-black text-eco-900 dark:text-white italic tracking-tight">Eco-Drop Locator</h2>
          <p className="text-slate-500 dark:text-slate-400 font-medium">Real-time recycling points powered by OpenStreetMap & E-Drop Global Network.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-white dark:bg-slate-900 rounded-2xl p-1 border border-eco-100 dark:border-eco-900/40 shadow-sm">
            {[2000, 5000, 10000, 25000].map(r => (
              <button
                key={r}
                onClick={() => { setRadius(r); if(userLocation) fetchCenters(userLocation[0], userLocation[1], r); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${radius === r ? 'bg-eco-600 text-white shadow-lg' : 'text-slate-500 hover:text-eco-600'}`}
              >
                {r/1000}km
              </button>
            ))}
          </div>
          <button 
            onClick={requestLocation}
            className="p-3 bg-white dark:bg-slate-900 border border-eco-100 dark:border-eco-900/40 rounded-2xl text-eco-600 hover:bg-eco-50 transition-colors shadow-sm"
            title="Refresh My Location"
          >
            <Navigation className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <div className="h-[450px] md:h-[550px] w-full rounded-[2.5rem] overflow-hidden border-4 border-white dark:border-slate-900 shadow-2xl relative z-0">
            {loading && (
              <div className="absolute inset-0 z-50 bg-white/70 dark:bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-4">
                <div className="relative">
                  <div className="w-20 h-20 border-4 border-eco-100 dark:border-eco-900/30 rounded-full"></div>
                  <div className="absolute inset-0 border-4 border-eco-600 border-t-transparent rounded-full animate-spin"></div>
                  <Recycle className="absolute inset-0 m-auto w-8 h-8 text-eco-600 animate-pulse" />
                </div>
                <p className="font-display font-black text-eco-900 dark:text-white animate-pulse italic tracking-tight">SCANNING ECO-SATELLITES...</p>
              </div>
            )}
            
            {error && !userLocation && (
              <div className="absolute inset-0 z-50 bg-white dark:bg-black p-8 flex flex-col items-center justify-center text-center">
                <div className="p-6 bg-red-100 dark:bg-red-900/20 text-red-600 rounded-[2rem] mb-6 shadow-lg">
                   <AlertCircle className="w-12 h-12" />
                </div>
                <h3 className="text-3xl font-display font-black mb-4 italic">LOCATION REQUIRED</h3>
                <p className="text-slate-500 mb-8 max-w-sm font-medium leading-relaxed">{error}</p>
                <form onSubmit={handleCitySearch} className="w-full max-w-md space-y-4">
                  <div className="relative">
                    <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                    <input 
                      type="text" 
                      placeholder="Enter city or zip code..."
                      className="w-full p-5 pl-14 bg-slate-100 dark:bg-slate-900 rounded-[1.5rem] border-2 border-slate-200 dark:border-slate-800 outline-none focus:border-eco-500 transition-all font-bold"
                      value={manualCity}
                      onChange={(e) => setManualCity(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="w-full bg-eco-900 dark:bg-eco-600 text-white font-black py-5 rounded-[1.5rem] shadow-xl shadow-eco-200 dark:shadow-none hover:bg-black dark:hover:bg-eco-700 transition-all uppercase tracking-widest">
                    Find Nearby Centers
                  </button>
                </form>
              </div>
            )}

            {userLocation ? (
              <MapContainer 
                center={userLocation} 
                zoom={14} 
                style={{ height: '100%', width: '100%' }}
                zoomControl={false}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <ChangeView center={userLocation} zoom={radius > 15000 ? 11 : radius > 5000 ? 13 : 15} />
                
                <Marker position={userLocation} icon={UserIcon}>
                  <Popup>
                    <div className="font-bold text-blue-600 p-1">Your location</div>
                  </Popup>
                </Marker>

                {centers.map(center => (
                  <Marker 
                    key={center.id} 
                    position={[center.lat, center.lon]} 
                    icon={LeafletIcon}
                    eventHandlers={{
                      click: () => {
                        setSelectedCenter(center);
                        const element = document.getElementById(`center-${center.id}`);
                        if (element) element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }
                    }}
                  >
                    <Popup className="eco-popup">
                      <div className="p-2 space-y-2 min-w-[220px]">
                        <div className="bg-eco-600 text-white px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest inline-block mb-1">Certified Center</div>
                        <h4 className="font-black text-eco-950 dark:text-white text-lg leading-tight uppercase italic">{center.name}</h4>
                        <p className="text-xs text-slate-500 font-medium leading-relaxed">{center.address}</p>
                        {center.phone && (
                          <div className="flex items-center gap-2 text-eco-600 text-[10px] font-bold">
                            <Phone className="w-3 h-3" />
                            <span>{center.phone}</span>
                          </div>
                        )}
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                          <span className="text-[10px] font-black text-eco-600 uppercase tracking-widest">{center.distance.toFixed(1)} km from you</span>
                          <a 
                            href={`https://www.google.com/maps/dir/?api=1&destination=${center.lat},${center.lon}`}
                            target="_blank"
                            rel="noopener noreferrer" 
                            className="text-eco-600 font-bold text-xs hover:underline flex items-center gap-1"
                          >
                             Map <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            ) : !error && (
              <div className="bg-slate-50 dark:bg-black w-full h-full flex flex-col items-center justify-center gap-4">
                 <Loader2 className="w-16 h-16 text-eco-200 animate-spin" />
                 <p className="text-slate-400 font-black tracking-widest uppercase text-xs">Requesting Geo-Location...</p>
              </div>
            )}
          </div>
        </div>

        <div 
          ref={scrollRef}
          className="space-y-6 lg:max-h-[850px] lg:overflow-y-auto lg:pr-4 custom-scrollbar relative"
        >
          <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-eco-100 dark:border-eco-900/30 shadow-sm flex items-center justify-between mb-2 sticky top-0 z-10 backdrop-blur-md bg-white/80 dark:bg-slate-900/80">
             <div className="flex items-center gap-3">
                <div className="p-2 bg-eco-50 dark:bg-eco-900/20 text-eco-600 rounded-lg"><Filter className="w-4 h-4" /></div>
                <h3 className="font-black text-slate-800 dark:text-white uppercase tracking-widest text-xs">Recommended</h3>
             </div>
             <div className="flex items-center gap-2">
                <span className="text-[10px] font-black bg-eco-100 dark:bg-eco-900 text-eco-600 px-3 py-1 rounded-full uppercase italic">{centers.length} Centers</span>
                <button 
                  onClick={scrollToTop}
                  className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-eco-100 dark:hover:bg-eco-900/40 text-slate-400 hover:text-eco-600 transition-all"
                  title="Scroll to Top"
                >
                  <Navigation className="w-3 h-3 rotate-180" />
                </button>
             </div>
          </div>

          <div className="space-y-4">
            {loading && centers.length === 0 && [1, 2, 3].map(i => (
              <div key={i} className="bg-white dark:bg-slate-900 h-48 rounded-[2.5rem] animate-pulse border border-eco-100 dark:border-eco-900/10"></div>
            ))}

            {!loading && centers.length === 0 && userLocation && (
              <div className="bg-white dark:bg-slate-900 p-10 rounded-[2.5rem] border-2 border-dashed border-eco-100 dark:border-eco-900/40 text-center space-y-6 shadow-inner">
                <div className="w-20 h-20 bg-slate-50 dark:bg-eco-900/20 rounded-full flex items-center justify-center mx-auto text-slate-300">
                   <Search className="w-10 h-10" />
                </div>
                <div className="space-y-2">
                  <p className="text-slate-800 dark:text-white font-black uppercase text-sm italic">Area is clean!</p>
                  <p className="text-slate-400 font-medium text-xs">No centers found within {radius/1000}km of your pinpoint.</p>
                </div>
                <button 
                  onClick={() => { const next = radius + 5000; setRadius(next); if(userLocation) fetchCenters(userLocation[0], userLocation[1], next); }} 
                  className="px-6 py-4 bg-eco-600 text-white font-black text-xs rounded-2xl shadow-lg shadow-eco-100 dark:shadow-none uppercase tracking-widest hover:scale-105 transition-transform"
                >
                   Expand Search
                </button>
              </div>
            )}

            {centers.map((center, i) => (
              <motion.div 
                layout
                id={`center-${center.id}`}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                key={center.id}
                onClick={() => setSelectedCenter(center)}
                className={`p-6 bg-white dark:bg-slate-900 rounded-[2.5rem] border-4 transition-all cursor-pointer group space-y-5 flex flex-col relative overflow-hidden ${
                  selectedCenter?.id === center.id ? 'border-eco-600 shadow-2xl scale-[1.02]' : 'border-white dark:border-slate-800 hover:border-eco-200 dark:hover:border-eco-900/40 shadow-xl shadow-eco-100/20'
                }`}
              >
                {selectedCenter?.id === center.id && (
                  <div className="absolute top-0 right-0 p-4 bg-eco-600 text-white rounded-bl-3xl shadow-lg">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                )}
                
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                        <span className="text-[9px] font-black text-green-600 uppercase tracking-widest">verified Facility</span>
                      </div>
                      <h4 className="font-black text-eco-950 dark:text-white leading-tight group-hover:text-eco-600 transition-colors uppercase italic text-lg">{center.name}</h4>
                    </div>
                    <div className="shrink-0 flex flex-col items-end">
                       <div className="px-3 py-1 bg-eco-50 dark:bg-eco-950/40 text-eco-600 rounded-full text-[10px] font-black tracking-widest italic group-hover:bg-eco-600 group-hover:text-white transition-colors">
                          {center.distance.toFixed(1)} km
                       </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed italic pr-4">
                    {center.address}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 border-t border-slate-50 dark:border-eco-900/10">
                    <div className="flex items-center gap-2 text-slate-400">
                      <Clock className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-bold tracking-widest uppercase truncate max-w-[120px]">{center.hours}</span>
                    </div>
                    {center.phone && (
                      <div className="flex items-center gap-2 text-slate-400">
                        <Phone className="w-3.5 h-3.5" />
                        <span className="text-[10px] font-bold tracking-widest uppercase">{center.phone}</span>
                      </div>
                    )}
                    {center.website && (
                       <a 
                        href={center.website.startsWith('http') ? center.website : `https://${center.website}`} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-eco-600 hover:underline"
                        onClick={(e) => e.stopPropagation()}
                       >
                        <Share2 className="w-3.5 h-3.5" />
                        <span className="text-[10px] font-bold uppercase tracking-widest">Website</span>
                       </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-auto">
                  <a 
                    href={`https://www.google.com/maps/dir/?api=1&destination=${center.lat},${center.lon}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 py-4 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-black dark:hover:bg-eco-100 transition-all shadow-lg active:scale-95 group/btn"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ArrowUpRight className="w-4 h-4 group-hover/btn:translate-x-1 group-hover/btn:-translate-y-1 transition-transform" /> 
                    Directions
                  </a>
                  <button 
                    onClick={(e) => { e.stopPropagation(); onNavigateToSchedule(); }}
                    className="flex items-center justify-center gap-2 py-4 bg-eco-600 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-eco-700 transition-all shadow-lg shadow-eco-100/50 dark:shadow-none active:scale-95"
                  >
                    <Truck className="w-4 h-4" /> 
                    Schedule
                  </button>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="bg-gradient-to-br from-eco-900 to-eco-950 rounded-[2.5rem] p-8 md:p-10 text-white relative overflow-hidden group shadow-2xl">
            <div className="absolute -top-10 -right-10 p-8 opacity-10 group-hover:scale-125 transition-transform duration-700">
               <Recycle className="w-48 h-48 rotate-12" />
            </div>
            <div className="relative z-10 flex flex-col gap-6">
               <div className="space-y-4">
                  <h3 className="text-3xl font-display font-black italic tracking-tight leading-none uppercase">Impact Awareness</h3>
                  <p className="text-eco-100/80 text-sm leading-relaxed font-medium">Recycling is only the first step. Proper logging ensures that the precious metals in your devices don't end up leaching into groundwater.</p>
               </div>
               <div className="bg-white/5 border border-white/10 backdrop-blur-sm rounded-[2rem] p-6 text-center space-y-4">
                  <p className="text-4xl font-display font-black italic text-eco-400 tracking-tighter">17.4%</p>
                  <p className="text-[10px] font-bold text-eco-100/60 uppercase tracking-widest leading-tight">Global E-Waste currently gets recycled properly.</p>
                  <button 
                    onClick={() => { window.location.hash = '#info'; /* This will be handled by the hash listener if needed, but info view is also in App */ }}
                    className="w-full bg-white text-eco-900 font-black py-4 rounded-2xl hover:bg-eco-100 transition-colors uppercase tracking-widest text-xs"
                  >
                    View E-Stats
                  </button>
               </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function ChatView({ history, onSendMessage, isTyping, onClear }: { key?: string, history: ChatMessage[], onSendMessage: (m: string) => void, isTyping: boolean, onClear: () => void }) {
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Scroll on new messages or typing state change
  useEffect(() => {
    scrollToBottom();
  }, [history, isTyping]);

  // Handle auto-focus and initial setup
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isTyping) return;
    
    const messageToSend = input.trim();
    setInput(''); // Clear input immediately for better UX
    onSendMessage(messageToSend);
    
    // Maintain focus on Desktop
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 50, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 50, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 100, damping: 20 }}
      className="max-w-6xl mx-auto h-[calc(100vh-10rem)] flex flex-col bg-white dark:bg-black rounded-[2.5rem] shadow-2xl border border-eco-100 dark:border-eco-900/30 overflow-hidden"
      id="chat-view"
    >
      <header className="px-8 py-6 border-b border-eco-50 dark:border-eco-900/10 bg-white/80 dark:bg-black/80 backdrop-blur-md flex items-center justify-between z-10">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-gradient-to-br from-eco-400 to-eco-700 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-eco-200 dark:shadow-none transition-transform hover:rotate-6">
            <EcoBotLogo />
          </div>
          <div>
            <h3 className="font-display font-bold text-xl text-eco-900 dark:text-eco-100">EcoBot Assistant</h3>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span className="text-xs text-eco-600 dark:text-eco-400 font-bold uppercase tracking-widest">Active & Ready</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={onClear} 
            title="Clear Chat"
            className="text-slate-400 hover:text-red-500 dark:hover:text-red-400 p-3 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/10 transition-all"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-8 py-10 space-y-8 bg-slate-50/30 dark:bg-black/20 scroll-smooth">
        {history.length === 0 && (
          <div className="text-center py-20 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="w-24 h-24 bg-white dark:bg-eco-900/10 rounded-[2.5rem] flex items-center justify-center mx-auto mb-8 border border-eco-100 dark:border-eco-900/20 shadow-xl shadow-eco-100/50 dark:shadow-none group overflow-hidden">
              <EcoBotLogo className="w-12 h-12 text-eco-600 group-hover:scale-110 transition-transform" />
            </div>
            <div className="space-y-4">
              <h2 className="text-3xl font-display font-bold text-eco-900 dark:text-eco-100">I'm your Eco-Assistant</h2>
              <p className="text-slate-500 dark:text-slate-400 text-lg max-w-sm mx-auto leading-relaxed">Ask me anything about e-waste disposal, recycling tips, or scheduling pickups.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-10 max-w-lg mx-auto">
              {[
                "What counts as e-waste?", 
                "How do I wipe my data?", 
                "Why recycle electronics?",
                "How to schedule a pickup?"
              ].map(tip => (
                <button 
                  key={tip}
                  onClick={() => onSendMessage(tip)}
                  className="px-6 py-4 bg-white dark:bg-eco-950/20 border border-eco-100 dark:border-eco-900/20 rounded-2xl text-sm font-bold text-eco-700 dark:text-eco-400 hover:border-eco-500 hover:bg-eco-50 dark:hover:bg-eco-900/30 transition-all shadow-sm text-left flex items-center justify-between group"
                >
                  {tip}
                  <ChevronRight className="w-4 h-4 text-eco-300 group-hover:text-eco-500 group-hover:translate-x-1 transition-all" />
                </button>
              ))}
            </div>
          </div>
        )}
        
        {history.map((msg) => (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            key={msg.id} 
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div className={`flex gap-4 max-w-[80%] ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
              <div className={`w-10 h-10 rounded-2xl flex-shrink-0 flex items-center justify-center mt-1 shadow-sm ${
                msg.role === 'user' ? 'bg-eco-900 dark:bg-eco-600 text-white' : 'bg-white dark:bg-black text-eco-600 border border-eco-100 dark:border-eco-900/30'
              }`}>
                {msg.role === 'user' ? <User className="w-5 h-5" /> : <EcoBotLogo className="w-5 h-5" />}
              </div>
              <div className={`px-6 py-4 rounded-[2rem] shadow-sm text-sm leading-relaxed transition-all ${
                msg.role === 'user' 
                  ? 'bg-eco-900 dark:bg-eco-950 text-white rounded-tr-none' 
                  : 'bg-white dark:bg-black text-slate-800 dark:text-slate-100 border border-eco-100 dark:border-eco-900/30 rounded-tl-none'
              }`}>
                <div className="prose prose-sm dark:prose-invert prose-eco max-w-none prose-p:leading-relaxed prose-pre:bg-slate-900 prose-pre:border prose-pre:border-slate-800">
                  <Markdown>{msg.text}</Markdown>
                </div>
              </div>
            </div>
          </motion.div>
        ))}
        
        {isTyping && (
          <div className="flex justify-start">
            <div className="flex gap-4 items-center">
              <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white dark:bg-black border border-eco-100 dark:border-eco-900/30 shadow-sm text-eco-600">
                <EcoBotLogo className="w-5 h-5" />
              </div>
              <div className="bg-white dark:bg-black px-6 py-4 rounded-3xl rounded-tl-none border border-eco-100 dark:border-eco-900/30 shadow-sm">
                <div className="flex gap-1.5">
                  <div className="w-2 h-2 bg-eco-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                  <div className="w-2 h-2 bg-eco-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                  <div className="w-2 h-2 bg-eco-400 rounded-full animate-bounce"></div>
                </div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} className="h-4" />
      </div>

      <div className="p-6 bg-white dark:bg-black border-t border-eco-50 dark:border-eco-900/30">
        <form onSubmit={handleSubmit} className="relative max-w-4xl mx-auto">
          <input 
            ref={inputRef}
            type="text" 
            placeholder="Type your question about e-waste..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isTyping}
            className="w-full pl-8 pr-20 py-6 bg-eco-50 dark:bg-eco-950/20 border-2 border-transparent focus:border-eco-500 focus:bg-white dark:focus:bg-black rounded-[2rem] outline-none transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500 text-slate-900 dark:text-white font-medium shadow-inner"
          />
          <button 
            type="submit"
            disabled={!input.trim() || isTyping}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-4 bg-eco-600 text-white rounded-[1.5rem] shadow-xl shadow-eco-200 dark:shadow-none hover:bg-eco-700 hover:scale-105 disabled:opacity-50 disabled:grayscale disabled:scale-100 transition-all flex items-center justify-center overflow-hidden group"
          >
            <Send className="w-6 h-6 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
          </button>
        </form>
        <p className="text-center text-[10px] text-slate-400 mt-4 font-bold uppercase tracking-[0.2em]">Powered by Gemini AI • Always verify disposal rules</p>
      </div>
    </motion.div>
  );
}

function LeaderboardView({ currentUser }: { key?: string, currentUser: { name: string, score: number, avatar?: string } }) {
  const allEntries = [...MOCK_LEADERBOARD, { ...currentUser, id: 'current', isCurrentUser: true }]
    .sort((a, b) => b.score - a.score);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.4 }}
      className="max-w-3xl mx-auto space-y-8"
    >
      <header className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="text-4xl font-display font-bold text-eco-900 dark:text-eco-50">Global Rankings</h1>
          <p className="text-slate-500 dark:text-slate-400">Join the top e-waste warriors worldwide.</p>
        </div>
        <div className="hidden md:flex flex-col items-end">
          <div className="flex items-center gap-2 text-eco-600 font-bold text-xl">
            <Coins className="w-6 h-6" />
            {currentUser.score}
          </div>
          <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Your Impact Score</p>
        </div>
      </header>

      <div className="bg-white dark:bg-black rounded-3xl border border-eco-100 dark:border-eco-900/30 overflow-hidden shadow-sm">
        <div className="grid grid-cols-12 p-6 bg-eco-50/50 dark:bg-eco-950/20 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b border-eco-100 dark:border-eco-900/10">
          <div className="col-span-2">Rank</div>
          <div className="col-span-7">Eco Citizen</div>
          <div className="col-span-3 text-right">Impact Score</div>
        </div>
        <div className="divide-y divide-eco-50 dark:divide-eco-900/10">
          {allEntries.map((entry, index) => (
            <div 
              key={entry.id} 
              className={`grid grid-cols-12 p-6 items-center transition-colors ${
                entry.isCurrentUser ? 'bg-eco-50 dark:bg-eco-900/10' : 'hover:bg-slate-50 dark:hover:bg-eco-950/10'
              }`}
            >
              <div className="col-span-2">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${
                  index === 0 ? 'bg-amber-100 text-amber-700' : 
                  index === 1 ? 'bg-slate-200 text-slate-700' : 
                  index === 2 ? 'bg-orange-100 text-orange-700' : 
                  'text-slate-400'
                }`}>
                  {index === 0 ? <Award className="w-5 h-5" /> : index + 1}
                </div>
              </div>
              <div className="col-span-7 flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-eco-100 dark:bg-eco-900/20 flex items-center justify-center text-eco-600 font-bold overflow-hidden">
                  {entry.avatar ? <img src={entry.avatar} alt={entry.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : <User className="w-5 h-5" />}
                </div>
                <div>
                  <p className={`font-bold ${entry.isCurrentUser ? 'text-eco-900 dark:text-eco-50' : 'text-slate-700 dark:text-slate-200'}`}>
                    {entry.name} {entry.isCurrentUser && <span className="ml-2 text-[10px] bg-eco-600 text-white px-2 py-0.5 rounded-full">YOU</span>}
                  </p>
                  <p className="text-xs text-slate-400">Verified Eco Citizen</p>
                </div>
              </div>
              <div className="col-span-3 text-right">
                <div className="flex items-center justify-end gap-1 font-display font-bold text-eco-900 dark:text-eco-100">
                  <span className="text-lg">{entry.score.toLocaleString()}</span>
                  <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-eco-50 dark:bg-eco-900/10 p-6 rounded-3xl border border-eco-100 dark:border-eco-900/20 space-y-2">
          <TrendingUp className="w-6 h-6 text-eco-600" />
          <h4 className="font-bold text-eco-900 dark:text-eco-50">Impact Growth</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">Recycle consistently to maintain your streak and bonus points.</p>
        </div>
        <div className="bg-amber-50 dark:bg-amber-900/10 p-6 rounded-3xl border border-amber-100 dark:border-amber-900/20 space-y-2">
          <Target className="w-6 h-6 text-amber-600" />
          <h4 className="font-bold text-eco-900 dark:text-eco-50">Monthly Goal</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">You're 240 points away from the 'Gold Recycler' badge this month.</p>
        </div>
        <div className="bg-blue-50 dark:bg-blue-900/10 p-6 rounded-3xl border border-blue-100 dark:border-blue-900/20 space-y-2">
          <Award className="w-6 h-6 text-blue-600" />
          <h4 className="font-bold text-eco-900 dark:text-eco-50">Global Impact</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">Top 10% of users have saved over 500kg of CO2 this year.</p>
        </div>
      </div>
    </motion.div>
  );
}

function QuizView({ lastQuizAt, onQuizComplete }: { key?: string, lastQuizAt: number | null, onQuizComplete: (points: number) => void }) {
  const allQuestions = [
    {
      q: "Which of these is considered hazardous e-waste?",
      a: ["Aluminum cans", "Glass bottles", "Lead-acid batteries", "Paper boxes"],
      c: 2,
      f: "Lead-acid batteries contain lead and sulfuric acid, which are highly toxic and corrosive."
    },
    {
      q: "What does 'E-waste' stand for?",
      a: ["Environmental waste", "Electronic waste", "Energy waste", "Essential waste"],
      c: 1,
      f: "E-waste refers to any electronic equipment that is near the end of its useful life."
    },
    {
      q: "Which toxic metal is commonly found in old CRT monitors?",
      a: ["Lead", "Gold", "Silver", "Iron"],
      c: 0,
      f: "Old CRT monitors can contain up to 4-8 pounds of lead to protect users from radiation."
    },
    {
      q: "What percentage of global e-waste is estimated to be recycled properly?",
      a: ["Less than 20%", "Around 50%", "Over 80%", "Nearly 100%"],
      c: 0,
      f: "Only about 17.4% of e-waste is formally collected and recycled today."
    },
    {
      q: "Which country produces the most e-waste per capita?",
      a: ["USA", "Norway", "China", "India"],
      c: 1,
      f: "Norway has high consumption but also one of the world's best collection systems."
    },
    {
      q: "What should you do before recycling a smartphone?",
      a: ["Paint it", "Smash the screen", "Factory reset/wipe data", "Wash it with water"],
      c: 2,
      f: "Always wipe your personal data to prevent identity theft before recycling."
    },
    {
      q: "Which precious metal can be extracted from circuit boards?",
      a: ["Lead", "Mercury", "Gold", "Arsenic"],
      c: 2,
      f: "A ton of circuit boards can contain 40 to 800 times more gold than a ton of mined ore."
    },
    {
      q: "What is 'Urban Mining'?",
      a: ["Mining in cities", "Recycling metals from electronics", "Digging for coal in urban areas", "Planting trees in cities"],
      c: 1,
      f: "Urban mining is the process of reclaiming raw materials from spent products and buildings."
    },
    {
      q: "Which part of a computer contains the most toxic substances?",
      a: ["The keyboard", "The mouse", "The motherboard", "The plastic case"],
      c: 2,
      f: "Motherboards contain lead, mercury, and cadmium, requiring specialized recycling."
    },
    {
      q: "How many tons of e-waste are produced globally every year?",
      a: ["1 million", "10 million", "50+ million", "100,000"],
      c: 2,
      f: "The world generates over 50 million metric tons of e-waste annually and growing."
    },
    {
      q: "What is the primary danger of improper e-waste disposal in landfills?",
      a: ["Odors", "Toxic chemicals leaching into groundwater", "Space consumption", "Attracting pests"],
      c: 1,
      f: "Toxic substances like mercury and lead can seep into the soil and water supply."
    },
    {
      q: "Which of these is NOT usually considered e-waste?",
      a: ["Microwave", "Hair dryer", "Wooden table", "Electric toothbrush"],
      c: 2,
      f: "If it has a plug, battery, or electronic components, it's generally e-waste."
    },
    {
      q: "Batteries should be recycled separately because they:",
      a: ["Are too heavy", "Can cause fires if damaged", "Are made of wood", "Can be eaten"],
      c: 1,
      f: "Damaged lithium batteries can short-circuit and cause intense fires in garbage trucks."
    },
    {
      q: "The Basel Convention is an international treaty about:",
      a: ["Climate change", "Hazardous waste movement", "Space exploration", "Ocean fishing"],
      c: 1,
      f: "It aims to protect human health and the environment against the adverse effects of hazardous wastes."
    },
    {
      q: "What is 'Planned Obsolescence'?",
      a: ["Designing products to last longer", "Designing products with a limited useful life", "Making products cheaper", "Making products bigger"],
      c: 1,
      f: "It's an industrial policy of planning or designing a product with an artificially limited useful life."
    }
  ];

  const [quizState, setQuizState] = useState<'intro' | 'active' | 'completed'>('intro');
  const [currentQuestions, setCurrentQuestions] = useState<typeof allQuestions>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState<string>('');
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [pointParticles, setPointParticles] = useState<{ id: number, x: number, y: number, color: string }[]>([]);

  useEffect(() => {
    if (!lastQuizAt) return;

    const interval = setInterval(() => {
      const now = Date.now();
      const cooldownMs = 24 * 60 * 60 * 1000;
      const timeSinceLast = now - lastQuizAt;

      if (timeSinceLast < cooldownMs) {
        const remaining = cooldownMs - timeSinceLast;
        const hours = Math.floor(remaining / (1000 * 60 * 60));
        const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((remaining % (1000 * 60)) / 1000);
        setTimeLeft(`${hours}h ${minutes}m ${seconds}s`);
      } else {
        setTimeLeft('');
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [lastQuizAt]);

  const startQuiz = () => {
    if (timeLeft) return;
    const shuffled = [...allQuestions].sort(() => Math.random() - 0.5).slice(0, 10);
    setCurrentQuestions(shuffled);
    setCurrentIdx(0);
    setScore(0);
    setSelectedAnswer(null);
    setShowFeedback(false);
    setQuizState('active');
    // Scroll to top of quiz content on mobile
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAnswer = (idx: number) => {
    if (showFeedback) return;
    setSelectedAnswer(idx);
    setShowFeedback(true);
    if (idx === currentQuestions[currentIdx].c) {
      setScore(prev => prev + 1);
    }
  };

  const nextQuestion = () => {
    if (currentIdx + 1 < currentQuestions.length) {
      setCurrentIdx(prev => prev + 1);
      setSelectedAnswer(null);
      setShowFeedback(false);
    } else {
      setQuizState('completed');
    }
  };

  const finishQuiz = () => {
    const pointsReceived = score * 10;
    const colors = ['#fde047', '#facc15', '#eab308', '#ca8a04', '#84cc16'];
    const particles = Array.from({ length: 25 }).map((_, i) => ({
      id: Date.now() + i,
      x: (Math.random() - 0.5) * 300,
      y: (Math.random() - 0.5) * 300,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    setPointParticles(particles);

    // After animation, complete the quiz
    setTimeout(() => {
      onQuizComplete(pointsReceived);
      setPointParticles([]);
    }, 1200);
  };

  if (timeLeft) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <Clock className="w-16 h-16 text-eco-500 mb-6 animate-pulse" />
        <h2 className="text-2xl font-display font-bold mb-2">Daily Quiz Cooldown</h2>
        <p className="text-slate-500 mb-8 max-w-md">You've already completed your daily quiz. Come back in:</p>
        <div className="text-4xl font-mono font-bold text-eco-600 bg-eco-100 dark:bg-eco-900/20 px-8 py-4 rounded-3xl border-2 border-eco-500">
          {timeLeft}
        </div>
      </div>
    );
  }

  if (quizState === 'completed') {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center relative overflow-hidden">
        <AnimatePresence>
          {pointParticles.map((p) => (
            <motion.div
              key={p.id}
              initial={{ x: 0, y: 0, opacity: 1, scale: 0 }}
              animate={{ 
                x: p.x, 
                y: p.y - 400, 
                opacity: 0, 
                scale: [1, 1.5, 0],
                rotate: 360
              }}
              transition={{ duration: 1.2, ease: "easeOut" }}
              className="absolute z-50 pointer-events-none"
              style={{ left: '50%', top: '50%' }}
            >
              <Zap style={{ color: p.color }} className="w-6 h-6 fill-current" />
            </motion.div>
          ))}
        </AnimatePresence>
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="p-6 bg-yellow-100 rounded-full mb-6">
          <Trophy className="w-16 h-16 text-yellow-600" />
        </motion.div>
        <h2 className="text-3xl font-display font-bold mb-2">Quiz Finished!</h2>
        <p className="text-xl mb-8">You got <span className="font-bold text-eco-600">{score} / 10</span> correct</p>
        <div className="p-6 bg-eco-100 dark:bg-eco-900/20 rounded-3xl mb-8">
          <p className="text-sm font-medium uppercase tracking-wider text-eco-600 mb-1">Impact Score Earned</p>
          <p className="text-4xl font-bold text-eco-700">+{score * 10}</p>
        </div>
        <button 
          onClick={finishQuiz}
          className="w-full max-w-xs py-4 bg-eco-600 text-white rounded-2xl font-bold hover:bg-eco-700 transition shadow-lg shadow-eco-600/20"
        >
          Collect Points
        </button>
      </div>
    );
  }

  if (quizState === 'active') {
    const q = currentQuestions[currentIdx];
    return (
      <div className="py-8 space-y-8 max-w-2xl mx-auto px-4">
        <div className="space-y-6 text-center">
          <div className="inline-block px-4 py-1.5 bg-eco-100 dark:bg-eco-900/30 rounded-full">
            <span className="text-xs font-black text-eco-700 dark:text-eco-300 uppercase tracking-[0.2em]">Step {currentIdx + 1} of 10</span>
          </div>
          <h2 className="text-3xl md:text-4xl font-display font-bold leading-tight text-eco-900 dark:text-eco-50 drop-shadow-sm">{q.q}</h2>
        </div>

        <div className="grid gap-4">
          {q.a.map((opt, i) => {
            const isCorrect = i === q.c;
            const isSelected = i === selectedAnswer;
            
            let btnClass = "border-slate-100 dark:border-eco-900/30 bg-white dark:bg-eco-950/20 text-slate-800 dark:text-slate-100 shadow-sm";
            if (showFeedback) {
              if (isCorrect) btnClass = "border-eco-500 bg-eco-50 dark:bg-eco-900/40 text-eco-700 dark:text-eco-300 ring-4 ring-eco-500/10";
              else if (isSelected) btnClass = "border-red-500 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 ring-4 ring-red-500/10";
              else btnClass = "opacity-40 border-slate-100 dark:border-eco-900/10 text-slate-400 dark:text-slate-600 grayscale-[0.5]";
            } else {
              btnClass = "hover:border-eco-500 hover:bg-eco-50 dark:hover:bg-eco-900/20 border-slate-100 dark:border-eco-900/30 bg-white dark:bg-eco-950/20 text-slate-800 dark:text-slate-100 hover:shadow-md hover:-translate-y-0.5";
            }

            return (
              <button
                key={i}
                disabled={showFeedback}
                onClick={() => handleAnswer(i)}
                className={`w-full p-6 text-left border-3 rounded-[1.8rem] transition-all duration-300 font-bold flex items-center group ${btnClass}`}
              >
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center mr-5 font-black text-xs transition-all duration-300 ${
                  showFeedback && isCorrect ? 'bg-eco-600 text-white shadow-lg' : 
                  showFeedback && isSelected && !isCorrect ? 'bg-red-600 text-white shadow-lg' :
                  'bg-slate-100 dark:bg-eco-900/30 text-slate-500 group-hover:bg-eco-600 group-hover:text-white group-hover:rotate-12'
                }`}>
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1">{opt}</span>
                {showFeedback && isCorrect && <CheckCircle2 className="w-6 h-6 ml-auto text-eco-600 animate-in zoom-in" />}
                {showFeedback && isSelected && !isCorrect && <AlertCircle className="w-6 h-6 ml-auto text-red-600 animate-in zoom-in" />}
                {!showFeedback && <ChevronRight className="w-5 h-5 ml-auto text-slate-300 group-hover:text-eco-500 group-hover:translate-x-1 transition-all" />}
              </button>
            );
          })}
        </div>

        <AnimatePresence>
          {showFeedback && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-6 bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 rounded-2xl space-y-3"
            >
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 font-bold">
                <BrainCircuit className="w-5 h-5" />
                Did you know?
              </div>
              <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">{q.f}</p>
              <button 
                onClick={nextQuestion}
                className="w-full mt-4 py-4 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition"
              >
                {currentIdx === 9 ? "Finish Quiz" : "Next Question"}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Progress bar at the bottom */}
        <div className="space-y-2 pt-6">
          <div className="flex justify-between text-xs font-bold text-slate-400 uppercase tracking-widest">
            <span>Progress</span>
            <span>{((currentIdx + 1) / 10) * 100}%</span>
          </div>
          <div className="h-2 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <motion.div 
              className="h-full bg-eco-500" 
              initial={{ width: 0 }}
              animate={{ width: `${((currentIdx + (showFeedback ? 1 : 0)) / 10) * 100}%` }}
              transition={{ type: "spring", stiffness: 50 }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="p-6 bg-eco-100 dark:bg-eco-900/20 rounded-full mb-8">
        <BrainCircuit className="w-20 h-20 text-eco-600" />
      </div>
      <h2 className="text-3xl font-display font-bold mb-4">Daily Eco Quiz</h2>
      <p className="text-slate-500 mb-10 max-w-sm">Test your knowledge on e-waste and earn up to 100 Impact Points every day!</p>
      
      <div className="grid grid-cols-2 gap-4 mb-10 w-full">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800">
          <p className="text-sm text-slate-400 mb-1">Total Questions</p>
          <p className="text-xl font-bold">10</p>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800">
          <p className="text-sm text-slate-400 mb-1">Max Points</p>
          <p className="text-xl font-bold">100</p>
        </div>
      </div>

      <button 
        onClick={startQuiz}
        className="w-full py-5 bg-eco-600 text-white rounded-2xl font-bold text-lg hover:bg-eco-700 transition shadow-xl shadow-eco-600/30 flex items-center justify-center gap-3"
      >
        <Zap className="w-6 h-6 fill-white" />
        Start Quiz
      </button>
      <p className="mt-6 text-xs text-slate-400 uppercase tracking-widest font-bold">Available once every 24 hours</p>
    </div>
  );
}

function ETAIndicator({ createdAt }: { createdAt: number }) {
  const [timeLeft, setTimeLeft] = useState<string>('');

  useEffect(() => {
    const arrivalTime = createdAt + (2 * 60 * 60 * 1000); // 2 hours from creation
    
    const interval = setInterval(() => {
      const now = Date.now();
      const diff = arrivalTime - now;

      if (diff <= 0) {
        setTimeLeft('Arriving Now');
        clearInterval(interval);
      } else {
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeLeft(`${hours > 0 ? hours + 'h ' : ''}${minutes}m ${seconds}s`);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [createdAt]);

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2 h-2 bg-eco-500 rounded-full animate-pulse"></span>
      {timeLeft}
    </span>
  );
}

function InfoView({ onStartRecycling }: { onStartRecycling: () => void }) {
  const sections = [
    {
      title: "What is E-Waste?",
      icon: <Cpu className="w-8 h-8 text-blue-500" />,
      image: "https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&q=80&w=800",
      content: "Electronic waste or e-waste describes discarded electrical or electronic devices. Used electronics which are destined for refurbishment, reuse, resale, salvage recycling through material recovery, or disposal are also considered e-waste.",
      items: ["Computers & Laptops", "Smartphones & Tablets", "Monitors & TVs", "Printers & Keyboards"]
    },
    {
      title: "Why Recycle?",
      icon: <Leaf className="w-8 h-8 text-green-500" />,
      image: "https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?auto=format&fit=crop&q=80&w=800",
      content: "Recycling e-waste protects our environment and our health. Many electronics contain hazardous materials like lead, mercury, and cadmium that can leak into the soil and water if not disposed of properly.",
      items: ["Prevents Soil Pollution", "Saves Natural Resources", "Conserves Energy", "Reduces Greenhouse Gases"]
    },
    {
      title: "Data Security",
      icon: <ShieldCheck className="w-8 h-8 text-amber-500" />,
      image: "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&q=80&w=800",
      content: "Before recycling your devices, it's crucial to wipe your personal data. Simply deleting files isn't enough; use professional data destruction methods or factory resets to ensure your privacy.",
      items: ["Factory Reset Devices", "Remove SIM/SD Cards", "De-authorize Accounts", "Physical Disk Destruction"]
    },
    {
      title: "Impact Facts",
      icon: <Zap className="w-8 h-8 text-purple-500" />,
      image: "https://images.unsplash.com/photo-1473116763249-2faaef81ccda?auto=format&fit=crop&q=80&w=800",
      content: "The world produces over 50 million metric tons of e-waste annually. Only about 17% is documented as formally collected and recycled, leaving a massive amount of valuable materials and toxic waste unaccounted for.",
      items: ["Gold & Silver Recovery", "Rare Earth Elements", "Copper & Aluminum", "Iron & Steel"]
    }
  ];

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="max-w-6xl mx-auto space-y-12 pb-20"
      id="info-view"
    >
      <header className="text-center space-y-4">
        <h1 className="text-4xl md:text-5xl font-display font-black text-eco-900 dark:text-eco-100 italic tracking-tighter">E-WASTE GUIDE</h1>
        <p className="text-slate-500 dark:text-slate-400 text-lg max-w-2xl mx-auto">Everything you need to know about responsible electronics disposal and sustainability.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {sections.map((section, idx) => (
          <motion.div 
            key={section.title}
            initial={{ opacity: 0, x: idx % 2 === 0 ? -20 : 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: idx * 0.1 }}
            className="bg-white dark:bg-black rounded-[2.5rem] overflow-hidden border border-eco-100 dark:border-eco-900/30 shadow-xl shadow-eco-100/50 dark:shadow-none hover:shadow-2xl transition-all group"
          >
            <div className="h-48 relative overflow-hidden">
              <img 
                src={section.image} 
                alt={section.title} 
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-white dark:from-black via-transparent to-transparent"></div>
              <div className="absolute top-4 left-4">
                <div className="w-12 h-12 bg-white/90 dark:bg-black/90 backdrop-blur-sm rounded-2xl flex items-center justify-center shadow-lg">
                  {section.icon}
                </div>
              </div>
            </div>
            <div className="p-8 md:p-10 pt-4">
              <h2 className="text-2xl font-display font-bold text-eco-900 dark:text-eco-100 mb-4">{section.title}</h2>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed mb-8 text-lg font-medium">
                {section.content}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {section.items.map((item) => (
                  <div key={item} className="flex items-center gap-3 px-4 py-3 bg-eco-50/50 dark:bg-eco-900/10 rounded-xl border border-eco-100/50 dark:border-eco-900/10">
                    <div className="w-2 h-2 bg-eco-500 rounded-full"></div>
                    <span className="text-sm font-bold text-slate-700 dark:text-slate-300">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <motion.section 
        initial={{ opacity: 0, scale: 0.95 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        className="bg-white dark:bg-black rounded-[3rem] p-8 md:p-12 border border-eco-100 dark:border-eco-900/30 shadow-2xl relative overflow-hidden"
      >
        <div className="mb-10 text-center max-w-3xl mx-auto space-y-4">
          <h2 className="text-3xl md:text-4xl font-display font-black text-eco-900 dark:text-white italic tracking-tight">LEAKAGE & LOGISTICS MAP</h2>
          <p className="text-slate-500 dark:text-slate-400 font-medium">Visualizing common incorrect disposal paths and their environmental costs.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 relative">
          {/* Connector Line (Desktop) */}
          <div className="hidden lg:block absolute top-1/2 left-0 w-full h-1 bg-gradient-to-r from-transparent via-eco-100 dark:via-eco-900/30 to-transparent -translate-y-1/2 -z-10"></div>
          
          <div className="space-y-6">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/20 text-blue-600 rounded-lg"><Home className="w-5 h-5" /></div>
              <h4 className="font-bold uppercase tracking-widest text-xs text-slate-400">Common Sources</h4>
            </div>
            {[
              { label: 'Smartphones', loc: 'House Drawers', color: 'bg-blue-500' },
              { label: 'Batteries', loc: 'Kitchen Trash', color: 'bg-red-500' },
              { label: 'Computers', loc: 'Office Storage', color: 'bg-indigo-500' }
            ].map((s) => (
              <motion.div whileHover={{ x: 10 }} key={s.label} className="p-5 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between group">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{s.label}</p>
                  <p className="text-xs text-slate-500 font-medium">{s.loc}</p>
                </div>
                <div className={`w-3 h-3 rounded-full ${s.color} animate-pulse`}></div>
              </motion.div>
            ))}
          </div>

          <div className="flex flex-col items-center justify-center p-8 bg-eco-50/50 dark:bg-eco-950/20 rounded-[2.5rem] border-2 border-dashed border-eco-200 dark:border-eco-900/40 relative">
            <div className="absolute inset-0 flex items-center justify-center opacity-5 pointer-events-none">
               <AlertCircle className="w-48 h-48 text-red-500" />
            </div>
            <TrendingUp className="w-12 h-12 text-eco-600 mb-6" />
            <h3 className="text-xl font-display font-black text-center mb-4 italic">INCORRECT DISPOSAL FLOW</h3>
            <div className="space-y-4 w-full">
               <div className="text-center p-3 bg-red-100 dark:bg-red-900/20 text-red-600 rounded-xl text-xs font-bold uppercase tracking-tighter">
                  60% Ends in Landfills
               </div>
               <div className="text-center p-3 bg-amber-100 dark:bg-amber-900/20 text-amber-600 rounded-xl text-xs font-bold uppercase tracking-tighter">
                  25% Burned Unsafely
               </div>
               <div className="text-center p-3 bg-blue-100 dark:bg-blue-900/20 text-blue-600 rounded-xl text-xs font-bold uppercase tracking-tighter">
                  15% Exported Illegally
               </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-red-100 dark:bg-red-900/20 text-red-600 rounded-lg"><Zap className="w-5 h-5" /></div>
              <h4 className="font-bold uppercase tracking-widest text-xs text-slate-400">Environmental Cost</h4>
            </div>
            {[
              { impact: 'Toxic Leaching', detail: 'Groundwater Poisoning', color: 'border-red-200' },
              { impact: 'Atmospheric Ash', detail: 'Toxic Air Emissions', color: 'border-amber-200' },
              { impact: 'Resource Loss', detail: 'Valuable Metals Wasted', color: 'border-slate-200' }
            ].map((e) => (
              <motion.div whileHover={{ scale: 1.05 }} key={e.impact} className={`p-5 bg-white dark:bg-black rounded-2xl border ${e.color} dark:border-slate-800 shadow-sm`}>
                <div className="flex items-center justify-between mb-1">
                   <p className="font-bold text-slate-900 dark:text-white uppercase text-xs">{e.impact}</p>
                   <ArrowUpRight className="w-4 h-4 text-slate-300" />
                </div>
                <p className="text-xs text-slate-500 font-medium">{e.detail}</p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Legend */}
        <div className="mt-12 flex flex-wrap justify-center gap-8 pt-8 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-eco-500 rounded-full"></div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Safe Path</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-red-500 rounded-full"></div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Critical Leakage</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-amber-500 rounded-full"></div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Resource Drain</span>
          </div>
        </div>
      </motion.section>

      <section className="bg-eco-900 dark:bg-eco-950 rounded-[3rem] p-8 md:p-16 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 p-10 opacity-10">
          <Recycle className="w-64 h-64 rotate-12" />
        </div>
        <div className="relative z-10 space-y-6 max-w-2xl text-center md:text-left mx-auto md:mx-0">
          <h2 className="text-3xl md:text-5xl font-display font-black leading-tight italic">READY TO MAKE AN <span className="text-eco-400 underline decoration-white/20 underline-offset-8">IMPACT?</span></h2>
          <p className="text-eco-100 text-lg md:text-xl font-medium leading-relaxed">Your recycled electronics contribute to a circular economy, reducing the need for destructive mining and helping preserve our planet for future generations.</p>
          <div className="pt-4 flex flex-wrap justify-center md:justify-start gap-4">
            <button 
              onClick={onStartRecycling}
              className="px-8 py-4 bg-white text-eco-900 rounded-2xl font-black uppercase tracking-widest hover:bg-eco-50 transition-all flex items-center gap-2 group shadow-xl"
            >
              Start Recycling <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>
      </section>

      <div className="text-center pb-10">
        <p className="text-slate-400 text-xs font-bold uppercase tracking-[0.3em]">Stay Informed • Recycle Responsibly • Save Earth</p>
      </div>
    </motion.div>
  );
}

function NavLink({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (active && ref.current) {
      ref.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center'
      });
    }
  }, [active]);

  return (
    <button 
      ref={ref}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
      className={`relative flex md:flex-row flex-col items-center gap-1 md:gap-4 px-4 md:px-5 py-3 md:py-4 rounded-[1.5rem] font-bold transition-all duration-300 group shrink-0 md:w-full snap-center ${
        active 
          ? 'text-white' 
          : 'text-slate-500 dark:text-slate-400 hover:bg-eco-50 dark:hover:bg-eco-900/20 hover:text-eco-900 dark:hover:text-eco-100'
      }`}
    >
      {active && (
        <motion.div 
          layoutId="nav-bg"
          className="absolute inset-0 bg-eco-900 dark:bg-eco-600 rounded-[1.5rem] shadow-xl shadow-eco-200/50 dark:shadow-none z-0"
          transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
        />
      )}
      <div className={`relative z-10 transition-transform duration-300 ${active ? 'scale-110' : 'group-hover:scale-110'}`}>
        {icon}
      </div>
      <span className="relative z-10 text-[10px] md:text-sm uppercase tracking-widest md:normal-case md:tracking-normal">{label}</span>
    </button>
  );
}
