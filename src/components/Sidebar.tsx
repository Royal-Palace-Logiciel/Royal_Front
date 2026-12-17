// src/components/Sidebar.tsx
import React, { useState, useEffect, useRef } from 'react';
import { useHDA } from '../context/HDAContext';
import AuthService from '../services/authService';
import { ModuleType } from '../types';
import { canAccessModule } from '../utils/permissions';
import {
  LayoutDashboard, BedDouble, Hotel, UtensilsCrossed,
  Wine, Waves, DollarSign, X, MoreHorizontal,
  UserCog, UserRoundPlus, Martini, CalendarDays, FileSpreadsheet
} from 'lucide-react';
import logo from '../assets/logo_n.png';
import { useLocation, useNavigate } from 'react-router-dom';

interface NavItem {
  id: ModuleType | 'rapports_global';
  label: string;
  icon: React.ReactNode;
  iconColor: string;
  gradient: string;
  path: string;
  badge?: number;
  roles: string[];
}

const navItems: NavItem[] = [
  { id: 'dashboard', label: 'Tableau de Bord', icon: <LayoutDashboard size={20} />, iconColor: '#ea580c', gradient: 'from-accent to-accent-2', path: "/dashboard", roles: ['admin', 'manager'] },
  // Hébergement module temporarily disabled - commented out from navigation
  // { id: 'hebergement', label: 'Hébergement', icon: <BedDouble size={20} />, gradient: 'from-accent to-accent-2', path: "/hebergement", roles: ['admin', 'manager', 'receptioniste', 'housekeeping', 'caissier', 'caisse', 'stock_manager'] },
  { id: 'hotel', label: 'Hôtel', icon: <Hotel size={20} />, iconColor: '#d97706', gradient: 'from-accent to-accent-2', path: "/hotel", roles: ['admin', 'manager', 'receptioniste', 'housekeeping', 'caisse', 'caissier', 'stock_manager'] },
  { id: 'restaurant', label: 'Restaurant', icon: <UtensilsCrossed size={20} />, iconColor: '#e11d48', gradient: 'from-accent to-accent-2', path: "/restaurant", roles: ['admin', 'manager', 'receptioniste', 'caisse', 'caissier', 'stock_manager'] },
  { id: 'bar', label: 'Bar & Lounge', icon: <Wine size={20} />, iconColor: '#16a34a', gradient: 'from-accent to-accent-2', path: "/bar", roles: ['admin', 'manager', 'water', 'barman', 'hotesse', 'receptioniste', 'caissier', 'caisse', 'stock_manager'] },
  { id: 'spa', label: 'SPA — Piscine', icon: <Waves size={20} />, iconColor: '#0891b2', gradient: 'from-accent to-accent-2', path: "/spa", roles: ['admin', 'manager', 'caisse', 'caissier', 'receptioniste'] },
  // { id: 'alcool', label: 'Alcool', icon: <Martini size={20} />, gradient: 'from-amber-500 to-orange-500', path: "/alcool", roles: ['admin', 'manager', 'water', 'caissier', 'caisse', 'stock_manager'] },
  { id: 'finances', label: 'Finances', icon: <DollarSign size={20} />, iconColor: '#a87b22', gradient: 'from-accent to-accent-2', path: "/finances", roles: ['admin', 'manager', 'caisse', 'caissier'] },
  { id: 'rapports_global', label: 'Rapport', icon: <FileSpreadsheet size={20} />, iconColor: '#7c3aed', gradient: 'from-accent to-accent-2', path: "/rapport-global", roles: ['admin'] },
  { id: 'planning', label: 'Planning', icon: <CalendarDays size={20} />, iconColor: '#2563eb', gradient: 'from-accent to-accent-2', path: "/planning", roles: ['admin', 'manager'] },
  { id: 'clients', label: 'Clients', icon: <UserRoundPlus size={20} />, iconColor: '#65a30d', gradient: 'from-accent to-accent-2', path: "/clients", roles: ['admin', 'manager', 'receptioniste', 'caisse', 'caissier'] },
  { id: 'utilisateurs', label: 'Utilisateurs', icon: <UserCog size={20} />, iconColor: '#9333ea', gradient: 'from-accent to-accent-2', path: "/utilisateurs", roles: ['admin'] },
];

/* ─── ONDULATION COMME BORDURE ─── */
const WavyEdge: React.FC = () => (
  <div
    style={{
      position: 'absolute',
      right: '-12px',
      top: 0,
      height: '100%',
      width: '24px',
      pointerEvents: 'none',
      zIndex: 30,
      overflow: 'visible',
    }}
  >
    <svg
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
      }}
      preserveAspectRatio="none"
      viewBox="0 0 24 800"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="
          M12,0
          C18,40 6,90 12,150
          C18,210 6,270 12,330
          C18,390 6,450 12,510
          C18,570 6,630 12,690
          C18,740 6,780 12,800
        "
        fill="none"
        stroke="var(--color-border)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="
          M12,0
          C18,40 6,90 12,150
          C18,210 6,270 12,330
          C18,390 6,450 12,510
          C18,570 6,630 12,690
          C18,740 6,780 12,800
        "
        fill="none"
        stroke="var(--color-border)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ transform: 'translateX(2px)', opacity: 0.3 }}
      />
    </svg>
  </div>
);

/* ─── TOOLTIP CORRIGÉ AVEC POSITION DYNAMIQUE ─── */
interface TooltipProps {
  label: string;
  children: React.ReactNode;
  isActive?: boolean;
}

const Tooltip: React.FC<TooltipProps> = ({ label, children, isActive = false }) => {
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const showTooltip = visible && !isActive;

  const updatePosition = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setPosition({
        top: rect.top + rect.height / 2,
        left: rect.right + 12,
      });
    }
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
      }}
      onMouseEnter={() => {
        setVisible(true);
        updatePosition();
      }}
      onMouseLeave={() => {
        setVisible(false);
      }}
    >
      {children}
      {showTooltip && (
        <div
          style={{
            position: 'fixed',
            top: position.top,
            left: position.left,
            transform: 'translateY(-50%)',
            zIndex: 9999,
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-primary)',
            border: '1px solid var(--color-border)',
            fontSize: '12px',
            fontWeight: 500,
            padding: '6px 12px',
            borderRadius: '8px',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            boxShadow: 'var(--shadow-md)',
            letterSpacing: '0.01em',
          }}
        >
          <span
            style={{
              position: 'absolute',
              right: '100%',
              top: '50%',
              transform: 'translateY(-50%)',
              borderWidth: '5px',
              borderStyle: 'solid',
              borderColor: 'transparent var(--color-border) transparent transparent',
            }}
          />
          {label}
        </div>
      )}
    </div>
  );
};

/* ─── NAV BUTTON ─── */
interface NavButtonProps {
  item: NavItem;
  isActive: boolean;
  onClick: () => void;
}

const NavButton: React.FC<NavButtonProps> = ({ item, isActive, onClick }) => {
  const [hovered, setHovered] = useState(false);

  return (
    <Tooltip label={item.label} isActive={isActive}>
      <button
        onClick={onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          position: 'relative',
          width: '100%',
          minHeight: '42px',
          borderRadius: '8px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: '10px',
          padding: '0 12px',
          border: 'none',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          outline: 'none',
          background: isActive ? '#2D2819' : hovered ? '#25221A' : 'transparent',
          boxShadow: 'none',
          transform: 'none',
        }}
      >
        {isActive && (
          <span
            style={{
              position: 'absolute',
              left: '0',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '3px',
              height: '22px',
              borderRadius: '0 3px 3px 0',
              background: '#F2D28A',
            }}
          />
        )}

        <span
          style={{
            color: isActive ? '#F2D28A' : '#CFC9BA',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'color 0.15s ease',
          }}
        >
          {item.icon}
        </span>
        <span style={{ color: isActive ? '#F2D28A' : '#CFC9BA', fontSize: '14px', fontWeight: isActive ? 600 : 500, whiteSpace: 'nowrap' }}>
          {item.label}
        </span>

        {item.badge && !isActive && (
          <span
            style={{
              position: 'absolute',
              top: '-4px',
              right: '-4px',
              width: '16px',
              height: '16px',
              borderRadius: '50%',
              backgroundColor: 'var(--color-accent)',
              color: '#000000',
              fontSize: '9px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid var(--color-surface)',
            }}
          >
            {item.badge}
          </span>
        )}
      </button>
    </Tooltip>
  );
};


/* ─── SIDEBAR DESKTOP ─── */
export const Sidebar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const { state } = useHDA(); 

  const [currentUser, setCurrentUser] = useState(AuthService.getCurrentUser());

  useEffect(() => {
    const updateUser = () => setCurrentUser(AuthService.getCurrentUser());
    window.addEventListener('auth-change', updateUser);
    return () => window.removeEventListener('auth-change', updateUser);
  }, []);

  // FILTRAGE DES MODULES AVEC canAccessModule CENTRALISÉ
  const filteredNavItems = navItems.filter(item =>
    canAccessModule(currentUser, item.id, item.roles)
  );

  const unreadCount = state.notifications.length;

  const userInitials = currentUser
    ? `${currentUser.prenom?.[0] || ''}${currentUser.nom?.[0] || 'U'}`
    : 'U';
  const userFullName = currentUser
    ? `${currentUser.prenom || ''} ${currentUser.nom || ''}`.trim()
    : 'Utilisateur';
  const roleLabels: Record<string, string> = {
    admin: 'Administrateur', manager: 'Gestionnaire', receptioniste: 'Réceptionniste',
    caisse: 'Caissier', caissier: 'Caissier', housekeeping: 'Ménage',
    stock_manager: 'Gestionnaire de stock', water: 'Bar', barman: 'Barman', hotesse: 'Hôtesse',
  };
  const userRoleLabel = roleLabels[currentUser?.role?.toLowerCase() || ''] || currentUser?.role || 'Utilisateur';
  const notificationDetails = state.notifications.map((notification) => notification.message).join('\n');

  return (
    <>
      <aside
        className="hidden md:flex"
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          height: '100%',
          width: '232px',
          zIndex: 50,
          flexDirection: 'column',
          alignItems: 'stretch',
          backgroundColor: '#17150F',
          overflowX: 'hidden',
          overflowY: 'auto',
          boxShadow: 'none',
          outline: 'none',
          borderRight: '1px solid #36311F',
          padding: '18px 12px',
          gap: '18px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', marginBottom: '4px', borderRadius: '10px', background: '#25221A', border: '1px solid #36311F', color: '#fff', fontWeight: 600, fontSize: '14px' }}>

        {/* LOGO */}
          <button
            onClick={() => navigate('/dashboard')}
            style={{
              marginTop: '2px',
              marginBottom: '2px',
              width: '68px',
              height: '42px',
              borderRadius: '9px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: 'none',
              cursor: 'pointer',
              boxShadow: 'none',
              transition: 'opacity 0.15s, transform 0.15s',
              flexShrink: 0,
              overflow: 'hidden',
              padding: '3px',
              background: '#F4E9C8',
            }}
            onMouseEnter={e => (e.currentTarget.style.transform = 'scale(1.05)')}
            onMouseLeave={e => (e.currentTarget.style.transform = 'scale(1)')}
          >
            <img src={logo} alt="Logo Royal Palace" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
          </button>
          <span>Royal Palace<small style={{ display: 'block', fontSize: '11px', color: '#B5AE9C', fontWeight: 400 }}>Gestion hôtelière</small></span>
        </div>

        <nav
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '4px',
            padding: '0',
            overflowY: 'auto',
            scrollbarWidth: 'none',
            width: '100%',
          }}
        >
          {filteredNavItems.map((item) => (
            <NavButton
              key={item.id}
              item={item}
              isActive={location.pathname === item.path || (item.id === 'planning' && location.pathname.startsWith('/planning'))}
              onClick={() => navigate(item.path)}
            />
          ))}
        </nav>

        {/* Avatar et nom utilisateur */}
        <Tooltip label={userFullName}>
          <button type="button" onClick={() => navigate('/profile')} title={unreadCount ? `${unreadCount} notification(s) :\n${notificationDetails}` : userFullName} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '11px', padding: '10px', marginBottom: '4px', border: '1px solid #36311F', borderRadius: '12px', background: '#25221A', cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ position: 'relative', display: 'flex', flexShrink: 0, width: '40px', height: '40px', alignItems: 'center', justifyContent: 'center', borderRadius: '11px', background: '#B8902F', color: '#17150F', fontSize: '12px', fontWeight: 700 }}>
              {userInitials}
              {unreadCount > 0 && <span style={{ position: 'absolute', top: '-5px', right: '-5px', minWidth: '19px', height: '19px', padding: '0 4px', borderRadius: '999px', border: '2px solid #25221A', background: '#F2D28A', color: '#17150F', fontSize: '9px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </span>
            <span style={{ minWidth: 0, flex: 1 }}><span style={{ display: 'block', overflow: 'hidden', color: '#F4F0E6', fontSize: '13px', fontWeight: 600, textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{userFullName}</span><span style={{ display: 'block', marginTop: '3px', color: '#B5AE9C', fontSize: '11px' }}>{userRoleLabel}</span></span>
          </button>
        </Tooltip>
      </aside>

      <MobileBottomNav />
    </>
  );
};

/* ─── MOBILE BOTTOM NAV ─── */
const MobileBottomNav: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [showMore, setShowMore] = useState(false);
  const [currentUser, setCurrentUser] = useState(AuthService.getCurrentUser());

  useEffect(() => {
    const updateUser = () => setCurrentUser(AuthService.getCurrentUser());
    window.addEventListener('auth-change', updateUser);
    return () => window.removeEventListener('auth-change', updateUser);
  }, []);

  // FILTRAGE DES MODULES AVEC canAccessModule CENTRALISÉ
  const filteredNavItems = navItems.filter(item =>
    canAccessModule(currentUser, item.id, item.roles)
  );

  const bottomNavItems = filteredNavItems.slice(0, 4);
  const moreNavItems = filteredNavItems.slice(4);
  const hasMoreItems = moreNavItems.length > 0;

  const setModule = (path: string) => {
    navigate(path);
    setShowMore(false);
  };

  useEffect(() => {
    if (!showMore) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        !target.closest('#mobile-bottom-nav') &&
        !target.closest('#mobile-more-panel')
      ) {
        setShowMore(false);
      }
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [showMore]);

  const isMoreActive = moreNavItems.some(
    i => i.path === location.pathname
  );

  return (
    <>
      {showMore && hasMoreItems && (
        <>
          <div
            className="md:hidden fixed inset-0 z-40 print:hidden"
            style={{
              backgroundColor: 'rgba(0, 0, 0, 0.8)',
              backdropFilter: 'blur(4px)'
            }}
            onClick={() => setShowMore(false)}
          />
          <div id="mobile-more-panel" className="md:hidden fixed bottom-20 left-0 right-0 z-50 px-4 pb-2 print:hidden">
            <div
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: '16px',
                overflow: 'hidden',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div
                className="px-4 py-3 flex items-center justify-between"
                style={{ borderBottom: '1px solid var(--color-border)' }}
              >
                <span style={{ color: 'var(--color-primary)', fontSize: '14px', fontWeight: 600 }}>
                  Plus de modules
                </span>
                <button
                  onClick={() => setShowMore(false)}
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--color-surface-2)',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--color-muted)',
                  }}
                >
                  <X size={14} />
                </button>
              </div>
              <div style={{ padding: '8px' }}>
                {moreNavItems.map(item => {
                  const isActive = location.pathname === item.path || (item.id === 'planning' && location.pathname.startsWith('/planning'));
                  return (
                    <button
                      key={item.id}
                      onClick={() => setModule(item.path)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: isActive ? `${item.iconColor}1a` : 'transparent',
                        color: isActive ? item.iconColor : 'var(--color-muted)',
                        transition: 'all 0.15s',
                      }}
                    >
                      <span
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: isActive ? `${item.iconColor}24` : 'var(--color-surface-2)',
                          color: item.iconColor,
                        }}
                      >
                        {item.icon}
                      </span>
                      <span style={{ fontSize: '14px', fontWeight: 500, color: isActive ? item.iconColor : 'var(--color-secondary)' }}>
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      <nav
        id="mobile-bottom-nav"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 print:hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderTop: '1px solid var(--color-border)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          minHeight: '76px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '8px' }}>
          {bottomNavItems.map(item => {
            const isActive = location.pathname === item.path || (item.id === 'planning' && location.pathname.startsWith('/planning'));
            return (
              <button
                key={item.id}
                onClick={() => setModule(item.path)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '2px',
                  flex: 1,
                  padding: '4px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  cursor: 'pointer',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <span
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isActive ? `${item.iconColor}24` : 'var(--color-surface-2)',
                    color: item.iconColor,
                    boxShadow: isActive ? `0 0 14px ${item.iconColor}55` : 'none',
                    transform: isActive ? 'scale(1.06)' : 'scale(1)',
                    transition: 'all 0.15s',
                  }}
                >
                  {item.icon}
                </span>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 500,
                    color: isActive ? item.iconColor : 'var(--color-subtle)',
                  }}
                >
                  {item.label.split(' ')[0]}
                </span>
              </button>
            );
          })}

          {hasMoreItems && (
            <button
              onClick={() => setShowMore(!showMore)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '2px',
                flex: 1,
                padding: '4px',
                border: 'none',
                backgroundColor: 'transparent',
                cursor: 'pointer',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              <span
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isMoreActive || showMore ? '#2563eb24' : 'var(--color-surface-2)',
                  color: '#2563eb',
                  boxShadow: isMoreActive || showMore ? '0 0 14px #2563eb55' : 'none',
                  transition: 'all 0.15s',
                }}
              >
                <MoreHorizontal size={20} />
              </span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 500,
                  color: isMoreActive || showMore ? '#2563eb' : 'var(--color-subtle)',
                }}
              >
                Plus
              </span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
};
