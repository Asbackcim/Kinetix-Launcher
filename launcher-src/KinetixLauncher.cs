using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("Kinetix")]
[assembly: AssemblyDescription("Kinetix — AsbackDEV Oyun ve Uygulama Başlatıcısı")]
[assembly: AssemblyCompany("AsbackDEV")]
[assembly: AssemblyProduct("Kinetix")]
[assembly: AssemblyCopyright("Copyright © AsbackDEV")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace AsbackDEV.Kinetix
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            string appDir = @"C:\Users\gp125\.gemini\antigravity\scratch\game-app-launcher";
            string electronExe = Path.Combine(appDir, @"node_modules\electron\dist\electron.exe");

            if (!File.Exists(electronExe))
            {
                MessageBox.Show(
                    "Kinetix uygulama dosyaları bulunamadı:\n" + electronExe,
                    "Kinetix — AsbackDEV",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = electronExe,
                    Arguments = ".",
                    WorkingDirectory = appDir,
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Kinetix başlatılamadı:\n" + ex.Message,
                    "Kinetix — AsbackDEV",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
        }
    }
}
