export interface FindAndReplaceRule {
  findText: string;
  replaceWith: string;
  description?: string;
}

export interface WhiteLabelBranding {
  brandName: string;
  logoUrl: string;
  faviconUrl: string;
  primaryColor: string;
  secondaryColor: string;
  customCss: string;
  customJs: string;
  autoThemeColors?: boolean;
  hideFooter?: boolean;
  hideHeader?: boolean;
}

export interface WhiteLabelProxyConfig {
  _id?: string;
  clientId?: string;
  clientName: string;
  clientEmail: string;
  projectName: string;
  targetSourceUrl: string;
  whiteLabelDomain: string;
  branding: WhiteLabelBranding;
  findAndReplace: FindAndReplaceRule[];
  status: 'Active' | 'Pending DNS' | 'Paused';
  cnameTarget?: string;
  dnsTxtRecord?: string;
  deployedAt?: string | null;
  stats?: {
    totalVisits: number;
    lastVisitedAt?: string | null;
  };
  createdAt?: string;
  updatedAt?: string;
}
