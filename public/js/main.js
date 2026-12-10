/* Inicialização */
'use strict';
(function () {
  App.setTheme(localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  App.refreshProfessionals = async () => { App.state.professionals = await App.get('/professionals'); };

  App.boot = async function boot() {
    let me;
    try { me = await App.api('/me', { allow401: true }); }
    catch { return App.renderLogin(); }
    App.state.user = me.user;
    App.state.settings = me.settings;
    App.applyAccent(me.settings.accent);
    App.updateFavicon();
    document.title = me.settings.clinic_name;
    await Promise.all([App.refreshProfessionals(), App.get('/meta').then((m) => { App.state.meta = m; })]);
    App.renderShell();
    if (!location.hash || location.hash === '#/') {
      location.replace(`#/${App.can('dashboard') ? 'painel' : (App.NAV.flatMap((g) => g.items).find((i) => (i.admin ? App.isAdmin() : App.can(i.perm))) || { id: 'conta' }).id}`);
    }
    await App.dispatch();
    if (me.user.must_change_password) {
      App.toast('Por segurança, defina uma nova senha pessoal.', 'err');
      App.go('#/conta');
    }
  };

  window.addEventListener('hashchange', App.dispatch);
  App.boot();
})();
