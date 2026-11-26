#!/usr/bin/env bash
# One-time Google Cloud setup for Route B (run it in Cloud Shell: https://shell.cloud.google.com).
# It creates: an Artifact Registry repo, a deployer service account, and a Workload Identity
# pool that trusts ONLY your GitHub repo. No JSON keys are created.
set -euo pipefail

GITHUB_REPO="${1:?usage: ./gcp-setup.sh <github-owner>/<repo>}"   # e.g. octocat/catshop-mini
PROJECT_ID="$(gcloud config get-value project)"
REGION="${REGION:-us-central1}"
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
SA="github-deployer@${PROJECT_ID}.iam.gserviceaccount.com"

gcloud services enable run.googleapis.com artifactregistry.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

gcloud artifacts repositories create catshop --repository-format=docker --location="$REGION" || true
gcloud iam service-accounts create github-deployer --display-name="GitHub Actions deployer" || true
for role in roles/run.admin roles/artifactregistry.writer roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role="$role" --condition=None >/dev/null
done

gcloud iam workload-identity-pools create github --location=global --display-name="GitHub" || true
gcloud iam workload-identity-pools providers create-oidc github-provider \
  --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='${GITHUB_REPO}'" || true

gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/${GITHUB_REPO}"

cat <<EOF

✅ Done. Add these as GitHub repo VARIABLES (Settings → Secrets and variables → Actions → Variables):
  GCP_PROJECT_ID      = ${PROJECT_ID}
  GCP_REGION          = ${REGION}
  GCP_SERVICE_ACCOUNT = ${SA}
  GCP_WIF_PROVIDER    = projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/providers/github-provider
💡 Also set a budget alert: Billing → Budgets & alerts (e.g. \$5/month).
EOF
