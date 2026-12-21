export interface CarouselCardItem {
  id: string;
  title: string;
  author?: string;
  authorAvatar?: string;
  authorSubdued?: boolean;
  period?: string;
  subtitle?: string;
  image?: string;
  url?: string;
  engine?: string;
  engineVersion?: string;
  engineInstanceId?: string;
  engineInstanceIds?: string[];
  engineFamilyId?: string;
  engineFamilyName?: string;
  running?: boolean;
  missing?: boolean;
}
