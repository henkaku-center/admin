/**
 * API client for Henkaku Registry — Admin panel
 * Subset of the shared ApiClient focused on auth and user management.
 */

class ApiClient {
    constructor(baseUrl) {
        this.baseUrl = baseUrl.replace(/\/$/, '');
        this.accessToken = null;
        this.refreshToken = null;
        this._refreshPromise = null;
    }

    init() {
        this.accessToken = localStorage.getItem('registry_access_token');
        this.refreshToken = localStorage.getItem('registry_refresh_token');
    }

    // ── Auth ────────────────────────────────────────────────────

    async login(email, password) {
        const res = await this._fetch('/api/v1/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
        }, false);
        this._storeTokens(res.access_token, res.refresh_token);
        return res;
    }

    async refreshAuth() {
        if (!this.refreshToken) throw new Error('No refresh token');
        if (this._refreshPromise) return this._refreshPromise;
        this._refreshPromise = (async () => {
            try {
                const res = await this._fetch('/api/v1/auth/refresh', {
                    method: 'POST',
                    body: JSON.stringify({ refresh_token: this.refreshToken }),
                }, false);
                this._storeTokens(res.access_token, res.refresh_token);
                return res;
            } finally {
                this._refreshPromise = null;
            }
        })();
        return this._refreshPromise;
    }

    async me() {
        return this._fetch('/api/v1/auth/me');
    }

    logout() {
        this.accessToken = null;
        this.refreshToken = null;
        localStorage.removeItem('registry_access_token');
        localStorage.removeItem('registry_refresh_token');
    }

    get isAuthenticated() {
        return !!this.accessToken;
    }

    // ── Profile ───────────────────────────────────────────────

    async updateProfile(data) {
        return this._fetch('/api/v1/auth/me', {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    }

    async changePassword(currentPassword, newPassword) {
        return this._fetch('/api/v1/auth/change-password', {
            method: 'POST',
            body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
        });
    }

    // ── Dietary Info ─────────────────────────────────────────

    async updateDietaryInfo(data) {
        return this._fetch('/api/v1/auth/me/dietary', {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    }

    // ── Admin: Users ──────────────────────────────────────────

    async getUsers() {
        return this._fetch('/api/v1/auth/users');
    }

    async updateUserGovernance(userId, data) {
        return this._fetch(`/api/v1/auth/users/${userId}/governance`, {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    }

    async updateUserRole(userId, role) {
        return this._fetch(`/api/v1/auth/users/${userId}/role`, {
            method: 'PUT',
            body: JSON.stringify({ role }),
        });
    }

    async deleteUser(userId) {
        return this._fetch(`/api/v1/auth/users/${userId}`, { method: 'DELETE' });
    }

    // ── Emailed account links ─────────────────────────────────

    async inviteUser({ email, name, role = 'full_view', compassEntityId = null }) {
        return this._fetch('/api/v1/auth/invitations', {
            method: 'POST',
            body: JSON.stringify({ email, name, role, compass_entity_id: compassEntityId || null }),
        });
    }

    async resendInvite(userId) {
        return this._fetch(`/api/v1/auth/users/${userId}/invitation`, { method: 'POST' });
    }

    async sendPasswordReset(userId) {
        return this._fetch(`/api/v1/auth/users/${userId}/password-reset`, { method: 'POST' });
    }

    // SES block list: after a hard bounce or complaint, Amazon drops every later email to the
    // address. Sends then fail with 409 { code: 'email_blocked', user_id, ... }.
    async getEmailBlock(userId) {
        return this._fetch(`/api/v1/auth/users/${userId}/email-block`);
    }

    async clearEmailBlock(userId) {
        return this._fetch(`/api/v1/auth/users/${userId}/email-block`, { method: 'DELETE' });
    }

    async signOutUser(userId) {
        return this._fetch(`/api/v1/auth/users/${userId}/sign-out`, { method: 'POST' });
    }

    async signOutEverywhere() {
        return this._fetch('/api/v1/auth/sign-out-everywhere', { method: 'POST' });
    }

    // ── Activity Log ─────────────────────────────────────────

    async getActivityLog(params = {}) {
        const qs = new URLSearchParams();
        if (params.limit) qs.set('limit', params.limit);
        if (params.offset) qs.set('offset', params.offset);
        if (params.user_id) qs.set('user_id', params.user_id);
        if (params.path_contains) qs.set('path_contains', params.path_contains);
        if (params.category) qs.set('category', params.category);
        const query = qs.toString() ? `?${qs}` : '';
        return this._fetch(`/api/v1/activity${query}`);
    }

    // ── Website traffic ──────────────────────────────────────

    async getTraffic(kind, params = {}) {
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) {
            if (v !== undefined && v !== null && v !== '' && v !== false) qs.set(k, v);
        }
        const query = qs.toString() ? `?${qs}` : '';
        return this._fetch(`/api/v1/traffic/${kind}${query}`);
    }

    // ── AI connector tokens (MCP) ─────────────────────────────

    async listConnectorTokens() {
        return this._fetch('/api/v1/account/tokens');
    }

    // Returns the token record plus `token`, `mcp_url` and `mcp_endpoint`; the raw token is shown once.
    async createConnectorToken({ name, readOnly = false, scope = 'registry' }) {
        return this._fetch('/api/v1/account/tokens', {
            method: 'POST',
            body: JSON.stringify({ name, scope, read_only: readOnly }),
        });
    }

    async revokeConnectorToken(tokenId) {
        return this._fetch(`/api/v1/account/tokens/${tokenId}`, { method: 'DELETE' });
    }

    async getUserTokens(userId) {
        return this._fetch(`/api/v1/account/users/${userId}/tokens`);
    }

    async revokeUserToken(userId, tokenId) {
        return this._fetch(`/api/v1/account/users/${userId}/tokens/${tokenId}`, { method: 'DELETE' });
    }

    // ── Internal ──────────────────────────────────────────────

    _storeTokens(access, refresh) {
        this.accessToken = access;
        this.refreshToken = refresh;
        localStorage.setItem('registry_access_token', access);
        localStorage.setItem('registry_refresh_token', refresh);
    }

    async _fetch(path, opts = {}, withAuth = true) {
        const url = `${this.baseUrl}${path}`;
        const headers = opts.headers !== undefined ? { ...opts.headers } : { 'Content-Type': 'application/json' };

        if (withAuth && this.accessToken) {
            headers['Authorization'] = `Bearer ${this.accessToken}`;
        }

        let res = await fetch(url, { ...opts, headers });

        if (res.status === 401 && withAuth && this.refreshToken) {
            try {
                await this.refreshAuth();
                headers['Authorization'] = `Bearer ${this.accessToken}`;
                res = await fetch(url, { ...opts, headers });
            } catch {
                this.logout();
                throw new Error('Session expired. Please log in again.');
            }
        }

        if (res.status === 204) return null;

        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            const err = new Error(body.detail || `API error ${res.status}`);
            err.status = res.status;
            err.body = body;
            throw err;
        }

        return res.json();
    }
}
