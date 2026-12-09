import 'package:flutter/material.dart';
import '../config/theme.dart';

/// Full RecallVET logo (same paw + cross mark as the web app's AppLogo); compact = mark only
class AppLogo extends StatelessWidget {
  final double size;
  final bool compact;
  /// Word mark on a dark background (white "Recall", light green "VET")
  final bool light;

  const AppLogo({super.key, this.size = 36, this.compact = false, this.light = false});

  @override
  Widget build(BuildContext context) {
    final mark = SizedBox(width: size, height: size, child: CustomPaint(painter: _LogoMarkPainter()));
    if (compact) return mark;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      mark,
      SizedBox(width: size * 0.3),
      Text.rich(
        TextSpan(children: [
          TextSpan(text: 'Recall', style: TextStyle(fontWeight: FontWeight.w600, color: light ? Colors.white : AppTheme.primaryDark)),
          TextSpan(text: 'VET', style: TextStyle(fontWeight: FontWeight.w800, color: light ? AppTheme.accent : AppTheme.primary)),
        ]),
        style: TextStyle(fontSize: size * 0.58, letterSpacing: -0.3),
      ),
    ]);
  }
}

class _LogoMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    // Drawn on the web logo's 100 x 100 grid
    canvas.scale(size.width / 100, size.height / 100);
    const rect = Rect.fromLTWH(0, 0, 100, 100);
    canvas.drawRRect(
      RRect.fromRectAndRadius(rect, const Radius.circular(26)),
      Paint()..shader = const LinearGradient(
        begin: Alignment.topLeft, end: Alignment.bottomRight,
        colors: [AppTheme.primaryLight, AppTheme.primaryDark],
      ).createShader(rect),
    );
    final white = Paint()..color = Colors.white;
    canvas.drawCircle(const Offset(38, 30), 7.5, white);
    canvas.drawCircle(const Offset(62, 30), 7.5, white);
    canvas.drawCircle(const Offset(23, 46), 6.5, white);
    canvas.drawCircle(const Offset(77, 46), 6.5, white);
    canvas.drawOval(Rect.fromCenter(center: const Offset(50, 66), width: 42, height: 34), white);
    final cross = Paint()..color = AppTheme.primary;
    canvas.drawRect(const Rect.fromLTWH(47, 58, 6, 18), cross);
    canvas.drawRect(const Rect.fromLTWH(41, 64, 18, 6), cross);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
