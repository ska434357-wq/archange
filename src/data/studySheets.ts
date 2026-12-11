import type { SubjectSlug } from '../types/bank';

export interface StudySheet {
  id: string;
  subject: SubjectSlug;
  title: string;
  summary: string;
  keyFacts: { label: string; detail: string }[];
  bookPages: string;
}

export const STUDY_SHEETS: StudySheet[] = [
  {
    id: 'sheet-burkina-repere',
    subject: 'actualites-burkina',
    title: 'Burkina Faso : Dates clés, Figures & Géographie',
    summary:
      'Repères récurrents aux concours directs : Thomas Sankara, Norbert Zongo, fleuves du Burkina et actualités institutionnelles 2023–2024.',
    bookPages: 'Pages 5 – 19',
    keyFacts: [
      {
        label: 'Thomas Sankara',
        detail:
          'Né le 21 décembre 1949, Premier ministre de janvier à mai 1983 sous Jean-Baptiste Ouédraogo, assassiné le jeudi 15 octobre 1987. Bataille du rail lancée le 1er février 1985. Mémorial conçu par Diébédo Francis Kéré (inauguré le 02/03/2019).',
      },
      {
        label: 'Norbert Zongo',
        detail:
          'Nom de plume Henri Sebgo ; assassiné le 13 décembre 1998. Auteur de deux romans : « Le Parachutage » (1988, thème : révolte et liberté) et « Rougbeinga » (1990).',
      },
      {
        label: 'Sources des grands fleuves',
        detail:
          'Mouhoun : falaises de Banfora · Nakambé : vers Ouahigouya · Nazinon : vers Boussé · Léraba : au pied du Mont Ténakourou.',
      },
      {
        label: 'Institutions & Actu 2023–2024',
        detail:
          'SMIG porté à 45 000 F CFA le 1er juillet 2023 · Plateforme eDouanes lancée le 14 décembre 2023 (coût 2,8 milliards F CFA) · Journée des coutumes et traditions instituée pour le 15 mai de chaque année · Peine de mort retirée de la Constitution le 31 mai 2018.',
      },
    ],
  },
  {
    id: 'sheet-cedeao-uemoa-ohada',
    subject: 'afrique-monde',
    title: 'Organisations Africaines : CEDEAO, UEMOA & OHADA',
    summary:
      'Traités fondateurs, sièges, objectifs d’intégration économique et juridique indispensables aux épreuves de culture générale.',
    bookPages: 'Pages 34 – 48 & 266',
    keyFacts: [
      {
        label: 'OHADA',
        detail:
          'Organisation pour l’harmonisation en Afrique du droit des affaires : organisme à caractère juridique institué par le traité du 17 octobre 1993 à Port-Louis (révisé le 17 octobre 2008 à Québec).',
      },
      {
        label: 'Organisations des Nations Unies',
        detail:
          'OIT (Organisation Internationale du Travail) créée en 1919, siège à Genève, organe permanent : le BIT. L’ONU a connu deux secrétaires généraux africains (Boutros Boutros-Ghali et Kofi Annan).',
      },
      {
        label: 'Histoire contemporaine',
        detail:
          'Armistice de la Première Guerre mondiale : 11 novembre 1918 à Rethondes. Attentat de Sarajevo : 28 juin 1914. New Deal : politique économique lancée par Franklin Roosevelt après la crise de 1929.',
      },
    ],
  },
  {
    id: 'sheet-litterature-bf',
    subject: 'francais',
    title: 'Littérature Burkinabè & Africaine aux Concours',
    summary:
      'Pionniers des lettres voltaïques et burkinabè, œuvres phares et auteurs à connaître sans hésitation.',
    bookPages: 'Pages 69 – 74',
    keyFacts: [
      {
        label: 'Les pionniers du Burkina',
        detail:
          'Premier écrivain burkinabè : Augustin Dim Delobsom (« L’Empire du Mogho Naba »). Première romancière : Monique Ilboudo. Première poétesse : Pierrette Sandra Kanzié. Première femme dramaturge : Sophie Heidi Kam.',
      },
      {
        label: 'Œuvres & Auteurs majeurs',
        detail:
          '« Devoir de cuissage » : Hadiza Sanoussi · « Adama ou la force des choses » et « Le mariage de Tinga » : Pierre Claver Ilboudo · « La Dérive des Bozos » : Jacques Prosper Bazié · « Sueurs froides » (nouvelles) : William A. N. Combary.',
      },
      {
        label: 'Classiques africains',
        detail:
          '« Batouala » de René Maran (ancêtre du roman africain) · « Sous l’orage » de Seydou Badian (personnage de Kany) · « La ronde des jours » de Bernard B. Dadié · « Fils d’Agatha Moudio » de Francis Bebey (Grand Prix Littéraire d’Afrique Noire 1968).',
      },
    ],
  },
  {
    id: 'sheet-figures-style',
    subject: 'francais',
    title: 'Poésie, Versification & Figures de Style',
    summary:
      'Méthode rapide pour identifier instantanément les procédés stylistiques et métriques dans les extraits de concours.',
    bookPages: 'Pages 81 – 86',
    keyFacts: [
      {
        label: 'Analogie & Substitution',
        detail:
          'Métaphore (comparaison sans outil) · Métonymie (contenant pour contenu : « boire trois bouteilles ») · Périphrase (plusieurs mots pour un seul) · Euphémisme (« conduit à sa dernière demeure »).',
      },
      {
        label: 'Opposition & Insistance',
        detail:
          'Oxymore (deux contraires côte à côte : « larmes de tendresse ») · Chiasme (structure AB / BA : « Un roi chantait en bas, en haut mourait un dieu ») · Gradation (« Je me meurs, je suis mort, je suis enterré ») · Hyperbole (« Je meurs de faim »).',
      },
      {
        label: 'Versification',
        detail:
          'Enjambement : phrase dépassant la fin du vers · Rejet : mot court rejeté au début du vers suivant · Contre-rejet : groupe commencé en fin de vers et achevé au vers suivant · Allitération (répétition de consonnes) vs Assonance (voyelles).',
      },
    ],
  },
  {
    id: 'sheet-maths-stat',
    subject: 'mathematiques',
    title: 'Mathématiques : Encadrements & Statistique Descriptive',
    summary:
      'Formules essentielles pour résoudre les calculs rapides de série statistique et d’encadrement sans calculatrice.',
    bookPages: 'Pages 118 – 126',
    keyFacts: [
      {
        label: 'Encadrements',
        detail:
          'Pour deux réels positifs a ∈ [a₁, a₂] et b ∈ [b₁, b₂], le produit ab est encadré par a₁b₁ ≤ ab ≤ a₂b₂. Attention à inverser les bornes si on multiplie par un nombre négatif (ex. -7 ≤ 1 - 2t ≤ -3 ⟹ 2 ≤ t ≤ 4).',
      },
      {
        label: 'Moyenne, Mode & Étendue',
        detail:
          'Moyenne = somme des valeurs / effectif total · Étendue = valeur max − valeur min · Mode = valeur ayant le plus grand effectif.',
      },
      {
        label: 'Invariance de la variance',
        detail:
          'Si l’on ajoute une même constante k (ex. +2) à toutes les valeurs d’une série quantitative, la moyenne augmente de k mais la variance et l’écart-type ne changent pas.',
      },
    ],
  },
  {
    id: 'sheet-pc-svt',
    subject: 'svt',
    title: 'Physique-Chimie & SVT : Lois Fondamentales',
    summary:
      'Synthèse des notions scientifiques les plus testées : électricité, chimie organique, œil humain et pathologies.',
    bookPages: 'Pages 141 – 160',
    keyFacts: [
      {
        label: 'Électricité & Chimie',
        detail:
          'Loi d’Ohm : U = R × I · En série : R_eq = R₁ + R₂ · En dérivation (parallèle) : même tension U aux bornes · Estérification (Alcool + Acide carboxylique) : réaction lente, limitée et athermique · Ions chlorures révélés par le nitrate d’argent.',
      },
      {
        label: 'Vision & Muscle',
        detail:
          'Œil : cristallin = organe accommodateur · choroïde = membrane nourricière · rétine = siège des cônes et bâtonnets · Myopie : image en avant de la rétine. Muscle : tétanos parfait = excitations très rapprochées.',
      },
      {
        label: 'Pathologies',
        detail:
          'Drépanocytose : hémoglobine anormale HbS déformant les hématies en faucille (dépistage par examens prénuptiaux) · Rachitisme : carence en vitamine D et sels minéraux · Vaccin : microbes ou toxines atténués.',
      },
    ],
  },
  {
    id: 'sheet-psychotechnique',
    subject: 'psychotechnique',
    title: 'Tests Psychotechniques : Clés de Décodage',
    summary:
      'Les 5 mécanismes logiques récurrents dans les séries alphanumériques et verbales du Grand Livre 2024.',
    bookPages: 'Pages 175 – 179 & 251',
    keyFacts: [
      {
        label: 'Suites de lettres & rangs',
        detail:
          'Convertir mentalement A=1 … Z=26 pour repérer les sauts constants (+3, +4) ou alternés. Penser aussi aux initiales connues (J F M A M J… ou voyelles A E I O U Y).',
      },
      {
        label: 'Codage mot ↔ nombre',
        detail:
          'Comparer d’abord lettre à lettre (ex. CAMION → MANIOC inverse l’ordre des lettres, donc 295743 → 593742). Vérifier si le chiffre final compte le nombre de lettres ou de traits.',
      },
      {
        label: 'Suites alternées',
        detail:
          'Quand une suite numérique monte et descend (ex. 2, 5, 4, 7, 7, 10, 11, 14…), séparer termes de rang impair et termes de rang pair.',
      },
    ],
  },
  {
    id: 'sheet-chronologie-burkina',
    subject: 'histoire-geo',
    title: 'Chronologie du Burkina Faso : 1919 à nos jours',
    summary:
      'Repères chronologiques complets de la Haute-Volta coloniale aux Quatre Républiques et transitions contemporaines.',
    bookPages: 'Le Grand Guide · Pages 58–64 & 150',
    keyFacts: [
      {
        label: 'Période coloniale & Indépendance',
        detail:
          '1919 : création de la colonie de Haute-Volta (premier gouverneur Édouard Hesling). 1932–1947 : suppression et partage entre Soudan français, Niger et Côte d’Ivoire, puis reconstitution en 1947. 11 déc. 1958 : proclamation de la République ; 5 août 1960 : indépendance proclamée par Maurice Yaméogo.',
      },
      {
        label: 'Les 4 Républiques',
        detail:
          'Ière République (1960–1966) : Maurice Yaméogo (chute le 3 janv. 1966). IIe (1970–1974) et IIIe Républiques (1977–1980) : Général Sangoulé Lamizana. IVe République : instaurée par la Constitution adoptée le 2 juin 1991.',
      },
      {
        label: 'Révolutions & Transitions',
        detail:
          '4 août 1983 : avènement du CNR avec Thomas Sankara ; 4 août 1984 : la Haute-Volta devient le Burkina Faso. 15 oct. 1987 : coup d’État de Blaise Compaoré. Oct. 2014 – 2015 : insurrection populaire et transition conduite par Michel Kafando.',
      },
      {
        label: 'Exploration précoloniale',
        detail:
          'Heinrich Barth est le premier Européen à fouler le territoire actuel du Burkina (Dori, juillet 1853), suivi de Krause, Binger, Crozat, Monteil et Fergusson.',
      },
    ],
  },
  {
    id: 'sheet-finances-fiscalite-bf',
    subject: 'eco-droit-socio',
    title: 'Finances Publiques & Fiscalité Burkinabè',
    summary:
      'Circuit d’exécution de la dépense publique, principe de séparation et régimes fiscaux au Burkina Faso.',
    bookPages: 'Le Grand Guide · Pages 138–139 & 147–148',
    keyFacts: [
      {
        label: 'Les 4 phases de la dépense publique',
        detail:
          '1) Engagement (acte qui fait naître la dette de l’État) → 2) Liquidation (vérification du service fait et calcul du montant) → 3) Ordonnancement (ordre de payer donné au comptable) → 4) Paiement (règlement effectif).',
      },
      {
        label: 'Séparation ordonnateurs / comptables',
        detail:
          'Les fonctions d’ordonnateur (qui engage, liquide et ordonnance) et de comptable public (qui détient les fonds et paie après contrôle de régularité) sont strictement incompatibles pour prévenir tout détournement.',
      },
      {
        label: 'Régimes d’imposition (CA)',
        detail:
          'La législation distingue : la Contribution des Micro-Entreprises / CSI (très petites structures), le Régime Simplifié d’Imposition (RSI) pour les entreprises intermédiaires, et le Régime du Réel Normal d’Imposition (RNI) à partir des seuils légaux (100 M FCFA ventes / 50 M FCFA services).',
      },
      {
        label: 'Principaux impôts & taxes',
        detail:
          'TVA : impôt indirect unique de 18 % supporté par le consommateur final · IUTS : retenu mensuellement sur les salaires · IS (Impôt sur les Sociétés) & IBICA (Bénéfices Industriels, Commerciaux et Agricoles) · TPA (Taxe Patronale et d’Apprentissage).',
      },
    ],
  },
  {
    id: 'sheet-economie-lexique',
    subject: 'eco-droit-socio',
    title: 'Économie : Chômage, Croissance & Pièges Sémantiques',
    summary:
      'Formules d’indicateurs, distinction flux/stock, effet d’éviction et typologie des biens collectifs.',
    bookPages: 'Le Grand Guide · Pages 88 & 169–190',
    keyFacts: [
      {
        label: 'Chômage : formules & formes',
        detail:
          'Taux de chômage = (Chômeurs / Population active) × 100. Taux d’activité = (Population active / Population en âge de travailler 15–64 ans) × 100. Formes : frictionnel (mobilité), conjoncturel (baisse de la demande) et structurel (inadéquation des qualifications).',
      },
      {
        label: 'Flux vs Stock (Pièges classiques)',
        detail:
          'Le revenu et l’épargne sont des FLUX (mesurés sur une période). La richesse (patrimoine) et la monnaie sont des STOCKS (mesurés à un instant donné).',
      },
      {
        label: 'Croissance potentielle & Effets',
        detail:
          'Croissance potentielle : rythme maximal soutenable sans tension inflationniste. Effet d’éviction : la hausse des dépenses publiques réduit l’investissement privé via la hausse des taux d’intérêt. Effet Tanzi-Olivera : l’inflation érode la valeur réelle des recettes fiscales.',
      },
      {
        label: 'Biens publics & tutélaires',
        detail:
          'Un bien public pur est non-rival et non-excluable (ex. éclairage public, défense nationale). Un bien tutélaire est jugé essentiel et garanti à tous (éducation, santé).',
      },
    ],
  },
  {
    id: 'sheet-institutions-lexique',
    subject: 'connaissances-generales',
    title: 'Lexique Politique & Distinctions Juridiques',
    summary:
      'Définitions à ne pas confondre aux concours directs : corps électoral, régime, assemblées et souveraineté.',
    bookPages: 'Le Grand Guide · Pages 199–220',
    keyFacts: [
      {
        label: 'Inscrits, votants & suffrages exprimés',
        detail:
          'Inscrits = citoyens figurant sur les listes électorales. Votants = inscrits ayant effectivement voté (inscrits − abstentions). Suffrages exprimés = votants déduction faite des bulletins blancs et nuls.',
      },
      {
        label: 'Gouvernement vs Régime politique',
        detail:
          'Le gouvernement désigne l’organe exécutif (Premier ministre, ministres et services). Le régime désigne le mode d’organisation et de répartition des pouvoirs politiques dans l’État.',
      },
      {
        label: 'Impérialisme vs Colonialisme',
        detail:
          'L’impérialisme est une domination économique, culturelle ou diplomatique pouvant laisser subsister l’indépendance formelle ; le colonialisme implique le contrôle politique et administratif direct par la métropole.',
      },
    ],
  },
];
