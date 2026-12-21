import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  ChevronDown,
  Clock,
  Cloud,
  Compass,
  Download,
  Flame,
  HelpCircle,
  MessageSquareText,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AppView } from '../types/bank';

interface HelpGuideViewProps {
  totalQuestions: number;
  totalExams: number;
  onNavigate: (view: AppView) => void;
  onStartSprint: () => void;
  onStartDailyChallenge: () => void;
  onStartMistakesReview: () => void;
  onOpenNotifications: (tab?: 'all' | 'news' | 'prefs') => void;
}

type GuideCategory = 'all' | 'start' | 'study' | 'exams' | 'tools';

interface GuideSection {
  id: string;
  category: Exclude<GuideCategory, 'all'>;
  title: string;
  summary: string;
  icon: typeof Compass;
  accent: string;
  steps: string[];
  actionLabel?: string;
  onActionKey?: 'dashboard' | 'subjects' | 'study' | 'exams' | 'cadre-a' | 'explorer' | 'review' | 'challenges' | 'ai' | 'sprint' | 'daily' | 'notif';
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const CATEGORY_TABS: { id: GuideCategory; label: string }[] = [
  { id: 'all', label: 'Tout voir' },
  { id: 'start', label: 'Bien démarrer' },
  { id: 'study', label: 'Révisions & QCM' },
  { id: 'exams', label: 'Concours & Défis' },
  { id: 'tools', label: 'Alertes & Hors-ligne' },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'offline',
    question: 'Puis-je réviser sans connexion Internet ?',
    answer:
      "Oui. Une fois l'application ouverte ou installée sur votre téléphone (écran d'accueil), les QCM, les 23 concours blancs, les fiches mémos et votre progression locale restent accessibles hors connexion. Votre abonnement reste valide localement et se resynchronise automatiquement dès le retour du réseau.",
  },
  {
    id: 'save-progress',
    question: 'Comment ne pas perdre ma progression en changeant de téléphone ?',
    answer:
      "Par défaut, votre progression est enregistrée dans le navigateur de votre appareil. Pour la retrouver sur un autre téléphone ou ordinateur, ouvrez l'onglet Défis · Cloud et connectez-vous avec votre compte Google. Vos résultats, favoris et statistiques seront automatiquement fusionnés et synchronisés.",
  },
  {
    id: 'push-iphone',
    question: "Pourquoi ne puis-je pas activer les alertes push sur mon iPhone ?",
    answer:
      "Sur iPhone et iPad (iOS 16.4 ou plus récent), les notifications push web fonctionnent uniquement si l'application est installée sur l'écran d'accueil. Dans Safari, appuyez sur le bouton Partager puis choisissez « Sur l'écran d'accueil ». Ouvrez ensuite Concours+ depuis son icône et activez les alertes dans la cloche de notifications.",
  },
  {
    id: 'pause-exam',
    question: 'Que se passe-t-il si je dois interrompre un Concours Blanc ?',
    answer:
      "Vous pouvez mettre votre épreuve en pause à tout moment depuis l'écran de session. Vos réponses déjà cochées, les questions marquées à revoir et le temps restant sont sauvegardés automatiquement. Un bandeau « Reprendre l'épreuve » s'affiche alors en haut du Tableau de bord.",
  },
  {
    id: 'scoring',
    question: 'Comment est calculée ma note sur 20 ?',
    answer:
      "Chaque session (série rapide, défi quotidien ou concours blanc) convertit automatiquement votre nombre de bonnes réponses en note sur 20. Dans le Tableau de bord, votre moyenne générale est calculée sur l'ensemble de vos sessions terminées.",
  },
  {
    id: 'access-code',
    question: "Comment fonctionne la durée de mon code d'accès (CP7J, CP06, CP12) ?",
    answer:
      "Le décompte de votre formule (essai 7 jours, 6 mois ou 12 mois) démarre uniquement lors de votre première activation. Vous pouvez consulter votre date d'expiration en bas de l'application à tout moment.",
  },
];

export function HelpGuideView({
  totalQuestions,
  totalExams,
  onNavigate,
  onStartSprint,
  onStartDailyChallenge,
  onStartMistakesReview,
  onOpenNotifications,
}: HelpGuideViewProps) {
  const [selectedCat, setSelectedCat] = useState<GuideCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);
  const { isIOS, isInstalled, isInstallable, install } = usePWAInstall();

  const sections: GuideSection[] = useMemo(
    () => [
      {
        id: 'daily',
        category: 'start',
        title: 'Question & Défi du jour',
        summary:
          'Votre rendez-vous quotidien automatique sur le Tableau de bord pour garder un rythme régulier sans surcharge.',
        icon: Sparkles,
        accent: 'text-sky-700 border-sky-200 bg-sky-50',
        steps: [
          'Répondez chaque matin à la Question du jour directement depuis le Tableau de bord pour lire son explication immédiate.',
          'Lancez le Défi quotidien (5 à 10 QCM chronométrés, équilibrés entre plusieurs disciplines) pour entraîner votre rapidité.',
          'Chaque tentative est ajoutée à votre historique et alimente votre Carnet de révision si vous faites une erreur.',
        ],
        actionLabel: 'Lancer le défi du jour',
        onActionKey: 'daily',
      },
      {
        id: 'subjects',
        category: 'study',
        title: `Matières & Explorateur (${totalQuestions.toLocaleString('fr-FR')} QCM)`,
        summary:
          'Révisez chapitre par chapitre dans 10 disciplines, incluant les actualités 2025–2026 (Burkina Faso, Afrique de l’Ouest, économie, littérature, monde).',
        icon: BookOpen,
        accent: 'text-indigo-700 border-indigo-200 bg-indigo-50',
        steps: [
          'Ouvrez Matières pour choisir une discipline, voir votre pourcentage de maîtrise et cibler un sous-thème précis.',
          'Utilisez l’Explorateur depuis le Tableau de bord pour rechercher un mot-clé précis (loi, institution, auteur, événement) et créer un quiz sur mesure.',
          'Enregistrez les questions importantes en favoris grâce à l’icône marque-page pendant vos sessions.',
        ],
        actionLabel: 'Parcourir les matières',
        onActionKey: 'subjects',
      },
      {
        id: 'study-hub',
        category: 'study',
        title: 'Fiches mémos, Flashcards & Carnet de révision',
        summary:
          'Mémorisez les dates, sigles et notions essentielles, puis corrigez durablement vos erreurs passées.',
        icon: RotateCcw,
        accent: 'text-emerald-700 border-emerald-200 bg-emerald-50',
        steps: [
          'Consultez Fiches & Flash avant ou après une série pour réviser les synthèses clés et vous auto-évaluer rapidement.',
          'Ouvrez le Carnet de révision pour retrouver toutes vos questions ratées et vos favoris regroupés au même endroit.',
          'Lancez une session de rattrapage : dès qu’une question ratée est réussie, votre maîtrise progresse.',
        ],
        actionLabel: 'Corriger mes erreurs',
        onActionKey: 'review',
      },
      {
        id: 'exams',
        category: 'exams',
        title: `Concours Blancs (${totalExams} épreuves de 50 QCM)`,
        summary:
          'Simulez les conditions réelles d’examen avec chronomètre, navigation libre et corrigé intégral commenté.',
        icon: Trophy,
        accent: 'text-amber-700 border-amber-200 bg-amber-50',
        steps: [
          'Sélectionnez un Concours Blanc dans le menu dédié pour démarrer l’épreuve chronométrée.',
          'Marquez d’un drapeau les questions qui vous font hésiter afin d’y revenir avant de valider.',
          'Mettez l’épreuve en pause si besoin : reprenez-la plus tard exactement là où vous l’avez laissée.',
          'En fin de session, consultez le corrigé détaillé question par question pour comprendre chaque réponse.',
        ],
        actionLabel: 'Voir les Concours Blancs',
        onActionKey: 'exams',
      },
      {
        id: 'cadre-a',
        category: 'exams',
        title: 'Module Cadre A (MEF · ASF & Inspecteur du Trésor)',
        summary:
          'Un espace spécialisé dédié aux concours professionnels du Ministère de l’Économie et des Finances du Burkina Faso.',
        icon: Award,
        accent: 'text-sky-800 border-sky-200 bg-sky-50',
        steps: [
          'Choisissez entre le mode entraînement expliqué (par matière : finances publiques, comptabilité publique, marchés publics…) et l’examen blanc de 2 heures.',
          'Actualisez la banque depuis le bouton dédié pour récupérer les derniers lots publiés.',
          'Votre progression et vos favoris Cadre A sont suivis séparément de la banque générale.',
        ],
        actionLabel: 'Ouvrir le module Cadre A',
        onActionKey: 'cadre-a',
      },
      {
        id: 'ai',
        category: 'study',
        title: 'Concours+ AI (explications guidées)',
        summary:
          'Un tuteur pédagogique pour approfondir une question difficile, clarifier une notion ou obtenir une méthode de mémorisation.',
        icon: MessageSquareText,
        accent: 'text-violet-700 border-violet-200 bg-violet-50',
        steps: [
          'Depuis n’importe quelle question corrigée pendant une session, cliquez sur « Demander à Concours+ AI » pour envoyer automatiquement son énoncé.',
          'Vous pouvez aussi ouvrir directement l’onglet Concours+ AI pour poser une question sur un chapitre précis ou demander un rappel de cours.',
          'Utilisez l’IA pour comprendre le « pourquoi » d’une réponse plutôt que de seulement apprendre la lettre correcte.',
        ],
        actionLabel: 'Ouvrir Concours+ AI',
        onActionKey: 'ai',
      },
      {
        id: 'challenges',
        category: 'exams',
        title: 'Défis & Synchronisation Cloud',
        summary:
          'Sauvegardez votre historique sur tous vos appareils et mesurez-vous aux autres candidats sur des épreuves communes.',
        icon: Cloud,
        accent: 'text-cyan-700 border-cyan-200 bg-cyan-50',
        steps: [
          'Connectez votre compte Google dans l’onglet Défis · Cloud pour activer la sauvegarde Cloud automatique.',
          'Rejoignez un défi ouvert ou créez le vôtre à partir d’un Concours Blanc ou d’une matière.',
          'Comparez votre score et votre durée avec les autres participants dans le classement.',
        ],
        actionLabel: 'Ouvrir Défis · Cloud',
        onActionKey: 'challenges',
      },
      {
        id: 'notifications',
        category: 'tools',
        title: 'Notifications automatiques & actualités',
        summary:
          'Ne manquez plus aucune Question du jour, aucun défi quotidien ni aucune information officielle sur les concours.',
        icon: Bell,
        accent: 'text-rose-700 border-rose-200 bg-rose-50',
        steps: [
          'Cliquez sur l’icône cloche en haut à droite pour ouvrir le centre de notifications (onglets Tout, Actualités et Préférences).',
          'Activez les notifications push pour recevoir vos alertes directement sur votre téléphone même lorsque l’app est fermée.',
          'Personnalisez les types d’alertes et votre créneau horaire préféré (GMT Ouagadougou).',
        ],
        actionLabel: 'Régler mes notifications',
        onActionKey: 'notif',
      },
      {
        id: 'pwa',
        category: 'tools',
        title: 'Installer l’application & mode hors-ligne',
        summary:
          'Ajoutez Concours+ sur l’écran d’accueil de votre téléphone ou ordinateur pour un accès plein écran rapide et fiable.',
        icon: WifiOff,
        accent: 'text-slate-700 border-slate-300 bg-slate-100',
        steps: [
          'Sur Android (Chrome) : cliquez sur « Installer l’app » quand le bouton apparaît, ou ouvrez le menu ⋮ puis « Ajouter à l’écran d’accueil ».',
          'Sur iPhone / iPad (Safari) : touchez le bouton Partager (carré avec flèche) puis « Sur l’écran d’accueil ».',
          'Sur ordinateur (Chrome / Edge) : cliquez sur l’icône d’installation dans la barre d’adresse.',
        ],
      },
    ],
    [totalQuestions, totalExams]
  );

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sections.filter((section) => {
      if (selectedCat !== 'all' && section.category !== selectedCat) return false;
      if (!q) return true;
      return (
        section.title.toLowerCase().includes(q) ||
        section.summary.toLowerCase().includes(q) ||
        section.steps.some((step) => step.toLowerCase().includes(q))
      );
    });
  }, [sections, selectedCat, searchQuery]);

  const handleAction = (key: GuideSection['onActionKey']) => {
    switch (key) {
      case 'dashboard':
        onNavigate('dashboard');
        break;
      case 'subjects':
        onNavigate('subjects');
        break;
      case 'study':
        onNavigate('study');
        break;
      case 'exams':
        onNavigate('exams');
        break;
      case 'cadre-a':
        onNavigate('cadre-a');
        break;
      case 'explorer':
        onNavigate('explorer');
        break;
      case 'review':
        onStartMistakesReview();
        break;
      case 'challenges':
        onNavigate('challenges');
        break;
      case 'ai':
        onNavigate('ai');
        break;
      case 'sprint':
        onStartSprint();
        break;
      case 'daily':
        onStartDailyChallenge();
        break;
      case 'notif':
        onOpenNotifications('prefs');
        break;
      default:
        break;
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      {/* Header Hero */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-800">
              <HelpCircle className="h-4 w-4" />
              <span>Aide & Guide d’utilisation</span>
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Comment bien utiliser Concours+ pour réussir vos épreuves
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
              Découvrez toutes les fonctionnalités de la plateforme, une méthode de révision
              quotidienne simple en 30 minutes et les réponses aux questions les plus fréquentes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onStartSprint}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 whitespace-nowrap"
            >
              <Flame className="h-4 w-4" />
              <span>Tester une série (15 Q)</span>
            </button>
            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                <span>Installer l’app</span>
              </button>
            )}
          </div>
        </div>

        {/* 4-Step Quick Start Strip */}
        <div className="grid gap-3 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: '01',
              title: 'Routine du matin',
              desc: 'Faites la Question du jour et le Défi quotidien sur le Tableau de bord.',
            },
            {
              step: '02',
              title: 'Révision ciblée',
              desc: 'Travaillez une matière à la fois avec les Fiches mémos et les quiz.',
            },
            {
              step: '03',
              title: 'Mise en situation',
              desc: 'Passez 1 à 2 Concours Blancs par semaine en mode chronométré.',
            },
            {
              step: '04',
              title: 'Correction des erreurs',
              desc: 'Revenez régulièrement dans votre Carnet de révision pour progresser.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5"
            >
              <span className="font-mono text-xs font-semibold text-sky-700">
                Étape {item.step}
              </span>
              <h2 className="text-sm font-semibold text-slate-950">{item.title}</h2>
              <p className="text-xs leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCat(tab.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  selectedCat === tab.id
                    ? 'bg-sky-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher dans le guide…"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Guide Cards Grid */}
        {filteredSections.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">
              Aucun sujet trouvé pour « {searchQuery} ».
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCat('all');
              }}
              className="text-xs font-semibold text-sky-700 hover:text-sky-800"
            >
              Réinitialiser les filtres
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredSections.map((sec) => {
              const Icon = sec.icon;
              return (
                <article
                  key={sec.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${sec.accent}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-display text-base font-semibold text-slate-950 leading-snug">
                          {sec.title}
                        </h3>
                        <p className="text-xs leading-relaxed text-slate-600">
                          {sec.summary}
                        </p>
                      </div>
                    </div>

                    <ul className="space-y-2 border-t border-slate-100 pt-3">
                      {sec.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700"
                        >
                          <span className="mt-0.5 font-mono text-[11px] font-semibold text-sky-700 shrink-0">
                            {idx + 1}.
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>

                    {sec.id === 'pwa' && isIOS && !isInstalled && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        Astuce iPhone/iPad détectée : ouvrez cette page dans Safari, touchez
                        Partager puis « Sur l’écran d’accueil » pour activer le plein écran et les
                        notifications push.
                      </div>
                    )}
                  </div>

                  {sec.actionLabel && sec.onActionKey && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => handleAction(sec.onActionKey)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-800"
                      >
                        <span>{sec.actionLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recommended Daily Plan */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-4">
          <Clock className="h-5 w-5 text-sky-700 shrink-0" />
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-950">
              Méthode recommandée : 30 minutes par jour
            </h2>
            <p className="text-xs text-slate-500">
              Un programme léger et régulier est plus efficace que de longues révisions espacées.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Moment</th>
                <th className="px-6 py-3">Durée</th>
                <th className="px-6 py-3">Activité dans Concours+</th>
                <th className="px-6 py-3">Objectif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              <tr>
                <td className="px-6 py-3.5 font-semibold text-slate-900">Matin</td>
                <td className="px-6 py-3.5 font-mono text-slate-700 tabular-nums">5 min</td>
                <td className="px-6 py-3.5 text-slate-700">
                  Question du jour + consultation des Actualités concours
                </td>
                <td className="px-6 py-3.5 text-slate-600">
                  Réveiller la mémoire et rester informé
                </td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-slate-900">Pause / Après-midi</td>
                <td className="px-6 py-3.5 font-mono text-slate-700 tabular-nums">15 min</td>
                <td className="px-6 py-3.5 text-slate-700">
                  Défi quotidien (5–10 Q) + 1 série ciblée dans une matière faible
                </td>
                <td className="px-6 py-3.5 text-slate-600">
                  Gagner en vitesse et en régularité
                </td>
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-semibold text-slate-900">Soir</td>
                <td className="px-6 py-3.5 font-mono text-slate-700 tabular-nums">10 min</td>
                <td className="px-6 py-3.5 text-slate-700">
                  Carnet de révision (erreurs du jour) + Flashcards ou Concours+ AI
                </td>
                <td className="px-6 py-3.5 text-slate-600">
                  Comprendre et ancrer durablement les notions
                </td>
              </tr>
              <tr className="bg-sky-50/40">
                <td className="px-6 py-3.5 font-semibold text-sky-900">Week-end</td>
                <td className="px-6 py-3.5 font-mono text-sky-900 tabular-nums">45–60 min</td>
                <td className="px-6 py-3.5 text-slate-800">
                  1 Concours Blanc complet (50 QCM) + lecture du corrigé intégral
                </td>
                <td className="px-6 py-3.5 text-slate-700">
                  Valider votre niveau en conditions réelles
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-xl font-semibold text-slate-950">
            Questions fréquentes
          </h2>
          <p className="text-xs text-slate-500">
            Les réponses rapides pour utiliser sereinement l’application au quotidien.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openFaqId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left hover:bg-slate-50/70 transition-colors"
                >
                  <span className="text-sm font-semibold text-slate-900">{item.question}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-4 text-xs sm:text-sm leading-relaxed text-slate-600">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
