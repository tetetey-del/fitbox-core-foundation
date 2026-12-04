import { useNavigate } from "@tanstack/react-router";
import { LogOut, User as UserIcon, ChevronDown, LifeBuoy, Shield, HelpCircle } from "lucide-react";
import { usePlatformAdmin } from "@/lib/cloud/platform";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CreditsBadge } from "@/components/members/CreditsBadge";
import { isFixedMode } from "@/lib/services/fixedSlots.service";
import { MembershipBadge } from "@/components/members/MembershipBadge";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { getMembershipStatus } from "@/lib/services/membership.service";
import { useDataVersion } from "@/lib/data-bus";
import { UserAvatar } from "@/components/members/UserAvatar";
import { logoutDestination } from "@/lib/demoReturn";

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  coach: "Coach",
  member: "Socio",
};

export function Header() {
  const { currentTenant, currentUser, session, logout } = useAuth();
  const navigate = useNavigate();
  const platformAdmin = usePlatformAdmin(!!session?.cloud && currentUser?.role === "admin");
  useDataVersion();
  if (!currentTenant || !currentUser) return null;

  const accent = currentTenant.brandColor;
  const isMember = currentUser.role === "member";
  const status = isMember ? getMembershipStatus(currentUser.id) : null;

  const handleLogout = () => {
    const to = logoutDestination();
    logout();
    navigate({ to });
  };

  return (
    <header className="h-14 flex items-center justify-between gap-3 border-b border-border px-3 sm:px-4 md:px-6 bg-background">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {currentTenant.logo ? (
          // En el celu no hay menú lateral: el logo del box va acá, al lado del nombre.
          <>
            <img
              src={currentTenant.logo}
              alt=""
              className="h-8 w-8 shrink-0 rounded-md object-contain md:hidden"
            />
            <span
              aria-hidden
              className="hidden h-6 w-1 rounded-full shrink-0 md:block"
              style={{ backgroundColor: accent }}
            />
          </>
        ) : (
          <span
            aria-hidden
            className="h-6 w-1 rounded-full shrink-0"
            style={{ backgroundColor: accent }}
          />
        )}
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground truncate">
            {currentTenant.name}
          </div>
          <div className="text-xs text-muted-foreground truncate">
            {ROLE_LABEL[currentUser.role]} · {currentUser.name}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isMember && status && (
          <>
            <MembershipBadge status={status} className="hidden sm:inline-flex" />
            {!isFixedMode(currentTenant) && <CreditsBadge userId={currentUser.id} className="hidden sm:inline-flex" />}
          </>
        )}
        <NotificationBell />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1.5" aria-label="Menú de cuenta">
              <UserAvatar name={currentUser.name} src={currentUser.avatar} className="h-7 w-7 text-[10px]" />
              <span className="hidden sm:inline text-sm">{currentUser.name.split(" ")[0]}</span>
              <ChevronDown className="h-3 w-3 opacity-60" strokeWidth={1.5} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="text-sm font-medium">{currentUser.name}</div>
              <div className="text-xs text-muted-foreground">{currentUser.email}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {isMember && (
              <DropdownMenuItem onClick={() => navigate({ to: "/mi-cuenta" })}>
                <UserIcon className="h-4 w-4 mr-2" strokeWidth={1.5} />
                Mi cuenta
              </DropdownMenuItem>
            )}
            {currentUser.role === "admin" && (
              <DropdownMenuItem onClick={() => navigate({ to: "/configuracion", hash: "plan" })}>
                <LifeBuoy className="h-4 w-4 mr-2" strokeWidth={1.5} />
                Mi plan y ayuda
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => navigate({ to: "/ayuda" })}>
              <HelpCircle className="h-4 w-4 mr-2" strokeWidth={1.5} />
              Ayuda
            </DropdownMenuItem>
            {platformAdmin && (
              <DropdownMenuItem onClick={() => navigate({ to: "/plataforma" })}>
                <Shield className="h-4 w-4 mr-2" strokeWidth={1.5} />
                Plataforma Kinflow
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={handleLogout}>
              <LogOut className="h-4 w-4 mr-2" strokeWidth={1.5} />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
