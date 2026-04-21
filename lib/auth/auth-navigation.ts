export function dashboardEntryRedirect(input: {
  userId: string | null;
  firstOrganizationId: string | null;
}): string | null {
  if (!input.userId) {
    return "/auth/sign-in?next=%2Fdashboard";
  }
  if (input.firstOrganizationId) {
    return `/dashboard/${input.firstOrganizationId}/contacts`;
  }
  return null;
}

export function authPageRedirect(input: {
  userId: string | null;
  nextPath?: string;
}): string | null {
  if (!input.userId) {
    return null;
  }
  return input.nextPath || "/dashboard";
}
