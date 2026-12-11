import 'dart:io';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../services/api_service.dart';
import 'form_widgets.dart';
import '../l10n/i18n.dart';

/// Downloads a PDF export of the API and opens the share sheet: open it in a PDF viewer,
/// print it, or send it to the client (WhatsApp, e-mail...).
Future<void> sharePdf(BuildContext context, String endpoint, String filename) async {
  final messenger = ScaffoldMessenger.of(context);
  messenger.showSnackBar(SnackBar(content: Text(tr('Préparation du PDF…')), duration: const Duration(seconds: 2)));
  String? error;
  final bytes = await ApiService().download(endpoint, onError: (m) => error = m);
  if (!context.mounted) return;
  messenger.hideCurrentSnackBar();
  if (bytes == null) { showSnack(context, error ?? tr('PDF indisponible'), error: true); return; }
  final dir = await getTemporaryDirectory();
  final file = File('${dir.path}/$filename');
  await file.writeAsBytes(bytes, flush: true);
  await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: 'application/pdf')], title: filename));
}

/// App bar button sharing a PDF export.
class PdfButton extends StatelessWidget {
  final String endpoint;
  final String filename;
  const PdfButton({super.key, required this.endpoint, required this.filename});

  @override
  Widget build(BuildContext context) => IconButton(
        icon: const Icon(Icons.picture_as_pdf_outlined),
        tooltip: 'PDF',
        onPressed: () => sharePdf(context, endpoint, filename),
      );
}
