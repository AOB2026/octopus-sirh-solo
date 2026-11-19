/**
 * Langue de l'interface (lot 43). Le français est la langue de référence ; l'anglais traduit l'enveloppe de l'application
 * (menu, barre supérieure, profil, paramètres, Octo). Les écrans métier restent en français (vocabulaire RH et paie français).
 */
import type { Langue } from "./preferences-const";
const EN: Record<string, string> = {
  "Mon espace": "My space", "Pilotage": "Management", "Talents": "Talent", "Paie": "Payroll", "Administration": "Administration", "Favoris": "Favourites",
  "Accueil": "Home", "Octo (assistant RH)": "Octo (HR assistant)", "Mon dossier": "My file", "Collaborateurs": "Employees", "Absences": "Absences", "Mon cycle horaire": "My work schedule",
  "Cycles horaires": "Work schedules", "Mes temps": "My time", "Temps et activités (GTA)": "Time & attendance", "Démarches RH": "HR requests", "Calendrier": "Calendar", "Organigramme": "Org chart",
  "Suivi des absences": "Absence tracking", "Mon équipe": "My team", "Alertes": "Alerts", "Tableau de bord": "Dashboard", "Effectifs": "Headcount", "Sorties": "Leavers",
  "Visites médicales": "Medical check-ups", "Compétences": "Skills", "Formation": "Training", "Entretiens": "Reviews", "Recrutement": "Recruitment", "Centre de documents": "Document centre",
  "Import CSV": "CSV import", "Comptes": "Accounts", "Journal d'activité": "Activity log", "Réglages": "Settings", "Entrées": "Onboarding", "Santé et bien-être": "Health & wellbeing",
  "Règlement intérieur": "Internal rules", "Coffre-fort numérique": "Digital safe", "Prime mobilité": "Mobility allowance", "Application mobile": "Mobile app",
  "Rechercher une personne, un poste, un service…": "Search a person, a job, a department…", "Mon profil": "My profile", "Paramètres": "Settings", "Déconnexion": "Sign out", "Notifications": "Notifications",
  "Actualités": "News", "Services": "Services", "Rendez-vous": "Appointments", "Données personnelles (RGPD)": "Personal data (GDPR)", "Besoin d'aide ?": "Need help?", "Offres du CSE": "Works council offers", "Mon planning": "My schedule", "Replier le volet": "Collapse panel", "Déplier le volet": "Expand panel",
  "Ajouter aux favoris": "Add to favourites", "Retirer des favoris": "Remove from favourites", "Replier": "Collapse", "Déplier": "Expand",
  "Une question ? Octo": "Questions? Ask Octo", "Administrateur RH": "HR administrator", "Manager": "Manager", "Collaborateur": "Employee",
};
export function t(langue: Langue, fr: string): string { return langue === "en" ? EN[fr] ?? fr : fr; }
