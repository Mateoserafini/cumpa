import { Request, Response, NextFunction } from "express";
import authService from "./auth.service";
import { User } from "@prisma/client";
import { getPrimaryFrontendUrl } from "../../utils/frontendUrl";

export class AuthController {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.register(req.body);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const clientIp = req.ip || req.socket.remoteAddress || "127.0.0.1";
      const result = await authService.login(req.body, clientIp);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = typeof req.params.token === "string" ? req.params.token : "";
      const result = await authService.verifyEmail(token);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async resendVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = req.body;
      const result = await authService.resendVerificationEmail(email);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = req.body;
      const result = await authService.forgotPassword(email);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, newPassword } = req.body;
      const result = await authService.resetPassword(token, newPassword);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await authService.getMe(req.user!.id);
      res.status(200).json(user);
    } catch (error) {
      next(error);
    }
  }

  async googleCallback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user as unknown as User | undefined;
      const frontendUrl = getPrimaryFrontendUrl();
      if (!user || !user.id) {
        res.redirect(`${frontendUrl}/login?error=oauth_failed`);
        return;
      }
      const token = authService.generateToken(user);
      const nonce = (req as Request & { oauthNonce?: string }).oauthNonce || "";
      // El token viaja en el fragmento (#): el navegador no lo envía al servidor ni queda en
      // logs de Vercel/proxies. El nonce permite al frontend verificar que el login lo inició él.
      const fragment = new URLSearchParams({ token, nonce }).toString();
      res.redirect(`${frontendUrl}/oauth-success#${fragment}`);
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();
export default authController;
